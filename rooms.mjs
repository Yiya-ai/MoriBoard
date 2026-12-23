import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const limit = 16 * 1024 * 1024
const idPattern = /^[\w.:-]{1,200}$/
const tokenPattern = /^[a-f0-9]{32}$/
const themes = ['default', 'colorful', 'retro', 'dark', 'soft', 'starry']
function check(ok, message = '房间请求无效') {
  if (!ok) throw Object.assign(new Error(message), { status: 400 })
}
function checkElements(items) {
  check(Array.isArray(items) && items.length <= 10000, '房间最多支持一万个顶层元素')
  const ids = new Set()
  for (const e of items) {
    check(
      e &&
        typeof e.id === 'string' &&
        idPattern.test(e.id) &&
        !ids.has(e.id) &&
        typeof e.type === 'string',
    )
    ids.add(e.id)
  }
}

export function initialState(input) {
  checkElements(input.children)
  return {
    revision: 1,
    title: String(input.title || '协作画布').slice(0, 120),
    theme: themes.includes(input.theme) ? input.theme : 'default',
    children: input.children,
    versions: Object.fromEntries(input.children.map((e) => [e.id, 1])),
  }
}

// Apply one editor transaction atomically. Tombstones prevent a stale edit
// from silently resurrecting a deleted element. No half-applied groups.
export function applyPatch(state, { base, put, remove }) {
  check(Number.isSafeInteger(base) && base > 0 && base <= state.revision)
  checkElements(put)
  check(
    Array.isArray(remove) &&
      remove.length <= 10000 &&
      remove.every((id) => typeof id === 'string' && idPattern.test(id)),
  )
  const keys = [...remove, ...put.map((e) => e.id)]
  check(new Set(keys).size === keys.length)
  const versions = new Map(Object.entries(state.versions))
  const rows = new Map(state.children.map((e) => [e.id, e]))
  const incoming = new Map(put.map((e) => [e.id, e]))
  if (
    keys.some(
      (id) =>
        (versions.get(id) || 0) > base &&
        JSON.stringify(rows.get(id)) !== JSON.stringify(incoming.get(id)),
    )
  )
    return null
  const revision = state.revision + 1
  for (const id of remove) rows.delete(id)
  for (const e of put) rows.set(e.id, e)
  for (const id of keys) versions.set(id, revision)
  const children = [...rows.values()]
  checkElements(children)
  return { ...state, children, revision, versions: Object.fromEntries(versions) }
}

export function createRoomApi(
  directory = process.env.MORI_DATA_DIR || join(process.cwd(), '.mori-data', 'rooms'),
  { platform = process.platform, rename = renameSync } = {},
) {
  const cache = new Map()
  function save(token, state) {
    const json = JSON.stringify(state)
    check(Buffer.byteLength(json) <= limit, '房间内容不能超过 16 MB')
    mkdirSync(directory, { recursive: true, mode: 0o700 })
    const file = join(directory, token + '.json')
    const temp = file + '.tmp'
    writeFileSync(temp, json, { mode: 0o600 })
    if (platform !== 'win32') return rename(temp, file)
    // Windows readers may briefly block replacement. Retry just the atomic
    // rename, keeping the old file and the transaction intact (48 ms total).
    const delays = [4, 12, 32]
    for (let attempt = 0; ; attempt++) {
      try {
        return rename(temp, file)
      } catch (error) {
        if (attempt >= delays.length || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, delays[attempt])
      }
    }
  }
  function sync(data) {
    const { token, client, cursor, base } = data
    check(
      typeof token === 'string' &&
        tokenPattern.test(token) &&
        typeof client === 'string' &&
        idPattern.test(client),
    )
    const now = Date.now()
    for (const [id, entry] of cache) if (now - entry.time > 60000) cache.delete(id)
    let room = cache.get(token)
    if (!room) {
      const file = join(directory, token + '.json')
      if (!existsSync(file)) throw Object.assign(new Error('房间不存在或链接有误'), { status: 404 })
      room = { state: JSON.parse(readFileSync(file, 'utf8')), users: new Map(), time: now }
      cache.set(token, room)
    }
    room.time = now
    for (const [id, peer] of room.users) if (now - peer.time > 5500) room.users.delete(id)
    check(room.users.has(client) || room.users.size < 32, '房间已满')
    const valid =
      Array.isArray(cursor) &&
      cursor.length === 2 &&
      cursor.every((n) => Number.isFinite(n) && Math.abs(n) < 1e8)
    room.users.set(client, { id: client, time: now, cursor: valid ? cursor : null })
    let conflict = false
    if (data.put || data.remove) {
      const next = applyPatch(room.state, data)
      if (next) {
        save(token, next)
        room.state = next
      } else conflict = true
    }
    const { revision, children, title, theme } = room.state
    return {
      revision,
      title,
      theme,
      conflict,
      users: [...room.users.values()],
      children: revision === base ? undefined : children,
    }
  }
  return async function rooms(req, res, next) {
    if (!req.url?.startsWith('/api/rooms/')) return next()
    const send = (status, data) => {
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      })
      res.end(JSON.stringify(data))
    }
    try {
      check(req.method === 'POST' && req.headers['content-type']?.split(';')[0].trim().toLowerCase() === 'application/json')
      const origin = req.headers.origin
      check(!origin || (URL.canParse(origin) && new URL(origin).host === req.headers.host))
      check(!req.headers['content-length'] || Number(req.headers['content-length']) <= limit, '房间内容不能超过 16 MB')
      let length = 0
      const chunks = []
      for await (const chunk of req) {
        length += chunk.length
        check(length <= limit, '房间内容不能超过 16 MB')
        chunks.push(chunk)
      }
      let input
      try {
        input = JSON.parse(Buffer.concat(chunks).toString())
      } catch {
        return send(400, { error: '房间请求不是有效的 JSON' })
      }
      check(input && typeof input === 'object' && !Array.isArray(input))
      if (req.url === '/api/rooms/create') {
        const token = randomBytes(16).toString('hex')
        save(token, initialState(input))
        return send(201, { token })
      }
      check(req.url === '/api/rooms/sync')
      send(200, sync(input))
    } catch (error) {
      send(error.status || 500, { error: error.status ? error.message : '房间存储暂不可用' })
    }
  }
}
