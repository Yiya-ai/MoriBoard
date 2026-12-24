import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'

const derive = promisify(scrypt)
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }
const ttl = 30 * 24 * 3600
const maxData = 11 * 1024 * 1024
const prefix = '/api/account/'
const hash = text => createHash('sha256').update(text).digest('hex')
const random = () => randomBytes(16).toString('hex')
const profile = ({ id, username, salt }) => ({ id, username, salt })
const load = file => existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null

function save(file, value) {
  const tmp = file + '.tmp'
  writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 })
  renameSync(tmp, file)
}

function authenticated(req, name, directory) {
  const pair = req.headers.cookie?.split(/;\s*/).find(item => item.startsWith(name + '='))
  const token = pair?.slice(name.length + 1)
  if (!token || !/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(token)) return
  const file = join(directory, token.slice(0,64) + '.json')
  const user = load(file)
  const digest = hash(token)
  if (!user?.sessions.some(s => s.digest === digest && s.until > Date.now())) return
  return { file, user, digest }
}

// One writer per directory. Credentials and encrypted snapshots have separate
// files so checking a session or an unchanged revision never loads a large board.
export function createAccountApi(
  directory = join(process.env.MORI_DATA_DIR || '.mori-data', 'accounts'),
  enabled = (process.env.MORI_ACCOUNTS ?? (process.env.NODE_ENV === 'production' ? 'off' : 'on')) === 'on',
) {
  const production = process.env.NODE_ENV === 'production'
  const revisions = new Map()
  let deriving = 0, uploading = 0
  let windowStart = 0, attempts = 0, registrations = 0
  const perUser = new Map()

  function limited(key, registering) {
    if (Date.now() - windowStart >= 60000) {
      windowStart = Date.now()
      attempts = registrations = 0
      perUser.clear()
    }
    const count = perUser.get(key) || 0
    if (deriving >= 3 || count >= 10 || attempts >= 90 || (registering && registrations >= 20)) return true
    perUser.set(key, count + 1)
    attempts++
    if (registering) registrations++
    return false
  }

  return async (req, res, next) => {
    if (!req.url?.startsWith(prefix)) return next()
    const send = (status, data = {}) => {
      res.writeHead(status, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' })
      res.end(JSON.stringify(typeof data === 'string' ? { error:data } : data))
    }
    if (!enabled) return send(403, '此站点未开启账号同步')
    const action = req.url.slice(prefix.length)
    if (!['register','login','session','logout','read','write','delete'].includes(action)) return send(404, '未知账号操作')
    if (req.method !== 'POST' || req.headers['content-type']?.split(';')[0] !== 'application/json')
      return send(400, '需要 JSON POST 请求')
    const { origin, host } = req.headers
    const secure = origin === 'https://' + host
    const dev = !production && origin === 'http://' + host && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)
    if (!host || (!secure && !dev)) return send(403, '请从本站 HTTPS 地址访问账号服务')

    const cookieName = secure ? '__Host-mori-account' : 'mori-account-local'
    const cookie = value => res.setHeader('Set-Cookie', cookieName + '=' + value +
      '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + (value ? ttl : 0) + (secure ? '; Secure' : ''))
    const unauthorized = () => send(401, '登录已失效，请重新登录')
    const writing = action === 'write'
    const limit = writing ? maxData + 1024 : 4096
    if (Number(req.headers['content-length']) > limit) return send(413, '请求内容过大')
    if (writing && uploading >= 3) return send(429, '同步繁忙，请稍后重试')
    if (writing) uploading++
    try {
      if (writing && !authenticated(req, cookieName, directory)) return unauthorized()
      let length = 0
      const chunks = []
      for await (const chunk of req) {
        length += chunk.length
        if (length > limit) return send(413, '请求内容过大')
        chunks.push(chunk)
      }
      let body
      try { body = JSON.parse(Buffer.concat(chunks).toString()) }
      catch { return send(400, '请求 JSON 无效') }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return send(400, '请求格式无效')

      const registering = action === 'register'
      const signingIn = registering || action === 'login'
      const auth = authenticated(req, cookieName, directory)
      if (!signingIn) {
        if (!auth) return unauthorized()
        if (action === 'session') return send(200, profile(auth.user))
        if (body.id !== auth.user.id) return send(403, '账号已切换，请刷新页面')
      }

      if (signingIn || action === 'delete') {
        const username = signingIn ? (typeof body.username === 'string' ? body.username.trim().normalize('NFC') : '') : auth.user.username
        if (!/^[\p{Script=Han}A-Za-z0-9._-]{3,40}$/u.test(username))
          return send(400, '用户名需为 3 至 40 位汉字、英文字母、数字或 ._-')
        const { password } = body
        if (typeof password !== 'string' || Array.from(password).length < 10 || Array.from(password).length > 128)
          return send(400, '密码需为 10 至 128 个字符')
        const key = hash(username.toLowerCase())
        if (limited(key, registering)) return send(429, '操作频繁，请稍后再试')
        const file = join(directory, key + '.json')
        const before = load(file)
        const passwordSalt = before?.passwordSalt ?? random()
        let proof
        deriving++
        try { proof = await derive(password, Buffer.from(passwordSalt,'hex'), 32, options) }
        finally { deriving-- }

        // Another device may have signed in, signed out or deleted the
        // account while scrypt ran. Commit against the current record only.
        let user = load(file)
        if (registering) {
          if (before || user) return send(409, '此用户名已注册')
          mkdirSync(directory, { recursive:true, mode:0o700 })
          if (readdirSync(directory).filter(name => name.endsWith('.json')).length >= 512)
            return send(507, '本站账号额度已满')
          user = { id:random(), username, salt:random(), passwordSalt, proof:proof.toString('hex'), sessions:[] }
        } else {
          if (!user || user.id !== before?.id || !timingSafeEqual(proof,Buffer.from(user.proof,'hex')))
            return send(401, '用户名或密码不正确')
          if (action === 'delete') {
            if (authenticated(req, cookieName, directory)?.user.id !== user.id) return unauthorized()
            const snapshot = join(directory, user.id + '.space')
            if (existsSync(snapshot)) unlinkSync(snapshot)
            revisions.delete(user.id)
            unlinkSync(file)
            cookie('')
            return send(200)
          }
        }
        const token = key + '.' + randomBytes(32).toString('hex')
        user.sessions = user.sessions.filter(s => s.until > Date.now() && s.digest !== auth?.digest).slice(-19)
        user.sessions.push({ digest:hash(token), until:Date.now() + ttl * 1000 })
        save(file, user)
        cookie(token)
        return send(registering ? 201 : 200, profile(user))
      }

      const { user } = auth
      if (action === 'logout') {
        user.sessions = user.sessions.filter(s => s.digest !== auth.digest)
        save(auth.file, user)
        cookie('')
        return send(200)
      }
      if (!Number.isSafeInteger(body.base) || body.base < 0) return send(400, '同步版本无效')
      const file = join(directory, user.id + '.space')
      let snapshot
      if (!revisions.has(user.id)) {
        snapshot = load(file)
        revisions.set(user.id, snapshot?.revision ?? 0)
      }
      const revision = revisions.get(user.id)
      if (!writing) {
        if (body.base === revision || !revision) return send(200, { revision })
        return send(200, snapshot ?? load(file))
      }
      if (body.base !== revision) return send(409, '其他设备已更新，请重新同步')
      const { data } = body
      if (typeof data !== 'string' || data.length < 38 || !/^[\w-]+$/.test(data))
        return send(400, '加密数据格式无效')
      if (data.length > maxData) return send(413, '加密工作区超过 11 MiB')
      save(file, { revision:revision + 1, data })
      revisions.set(user.id, revision + 1)
      return send(200, { revision:revision + 1 })
    } catch {
      return send(500, '账号存储暂不可用，请稍后重试')
    } finally {
      if (writing) uploading--
    }
  }
}
