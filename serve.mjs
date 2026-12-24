import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { execFile } from 'node:child_process'
import { createAccountApi } from './accounts.mjs'
import { createPenApi } from './pens.mjs'
import { createRoomApi } from './rooms.mjs'
import { networkInterfaces } from 'node:os'

const tablet = process.argv.includes('--tablet')
const candidates = tablet
  ? Object.entries(networkInterfaces())
      .flatMap(([name, list]) =>
        (list ?? [])
          .filter(
            (n) =>
              !n.internal &&
              n.family === 'IPv4' &&
              /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(n.address),
          )
          .map((n) => ({ name, address: n.address })),
      )
      .sort((a, b) => Number(/wi-?fi|无线/i.test(b.name)) - Number(/wi-?fi|无线/i.test(a.name)))
  : []
if (tablet && !candidates.length) {
  console.error('没有找到可用的局域网地址，请先连接可信的家庭或办公网络。')
  process.exit(1)
}
const host = tablet ? candidates[0].address : process.env.MORI_HOST || '127.0.0.1'
const port = Number(process.env.MORI_PORT || (tablet ? 7285 : 7281))
const address = host === '0.0.0.0' ? '127.0.0.1' : host.includes(':') ? '[' + host + ']' : host
const serviceUrl = (port) => 'http://' + address + ':' + port + '/'
const roomMode = process.env.MORI_ROOMS ?? (process.env.NODE_ENV === 'production' ? 'off' : 'on')
if (!['on', 'off'].includes(roomMode)) throw new Error('MORI_ROOMS must be on or off')
const types = {
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
}
function ready(actualPort = port) {
  const url = serviceUrl(actualPort)
  if (tablet) console.log('请在同一可信网络的 iPad 上用 Safari 打开下方地址。关闭本窗口可停止本次服务。')
  console.log('MoriBoard  ' + url)
  if (process.platform === 'win32' && process.argv.includes('--open'))
    execFile('explorer.exe', [url], { windowsHide: true })
}
const accounts = createAccountApi()
const pens = createPenApi()
const rooms = createRoomApi(tablet ? '.mori-data/tablet-rooms' : undefined)
const server = createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Frame-Options', 'SAMEORIGIN')
  if (req.url.startsWith('/api/rooms/') && roomMode === 'off') {
    res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify({ error: '当前服务未启用协作，个人白板可正常使用。' }))
    return
  }
  if (req.url.startsWith('/api/account/')) return accounts(req, res, () => res.writeHead(404).end())
  return pens(req, res, () => rooms(req, res, () => serveStatic(req, res)))
})
async function serveStatic(req, res) {
  const raw = req.url.split('?')[0]
  const health = raw === '/healthz'
  const path = raw === '/' || health ? '/index.html' : raw
  if (
    !['GET', 'HEAD'].includes(req.method) ||
    !/^\/(?:index\.html|sw\.js|mori\.svg|assets\/[\w.-]+|fonts\/(?:Xiaolai|Excalifont|ComicShanns|Nunito|Lilita|Cascadia|Virgil|Liberation)\/(?:[\w-]+\.woff2|LICENSE\.txt))$/.test(path) ||
    !types[extname(path)]
  ) {
    res.writeHead(404).end()
    return
  }
  try {
    const body = await readFile(new URL('./dist' + path, import.meta.url))
    const content = health ? Buffer.from('ok') : body
    res.writeHead(200, {
      'Content-Type': health ? types['.txt'] : types[extname(path)],
      'Content-Length': content.length,
      'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    })
    res.end(req.method === 'HEAD' ? undefined : content)
  } catch {
    res.writeHead(health ? 503 : 404).end('MoriBoard: run npm run build first')
  }
}
server.on('error', async (error) => {
  if (error.code === 'EADDRINUSE' && process.argv.includes('--open')) {
    const html = await fetch(serviceUrl(port), { signal: AbortSignal.timeout(3000) })
      .then((r) => r.text())
      .catch(() => '')
    if (html.includes('MoriBoard</title>')) {
      ready()
      return
    }
  }
  console.error(error.message)
  process.exitCode = 1
})
server.listen(port, host, () => ready(server.address().port))
