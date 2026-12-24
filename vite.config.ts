import { defineConfig } from 'vite'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createAccountApi } from './accounts.mjs'
import { createPenApi } from './pens.mjs'
import { createRoomApi } from './rooms.mjs'

export default defineConfig({
  plugins: [
    {
      name: 'moriboard-offline',
      apply: 'build',
      async writeBundle({ dir }) {
        if (!dir) return
        const html = await readFile(resolve(dir, 'index.html'), 'utf8')
        const version = createHash('sha256').update(html).digest('hex').slice(0, 16)
        const files = [...html.matchAll(/(?:src|href)="(\/assets\/[\w.-]+\.(?:js|css))"/g)].map(m => m[1])
        if (!files.some(path => path.endsWith('.js'))) throw Error('Missing offline entry script')
        await writeFile(resolve(dir, 'sw.js'), offlineWorker(version, ['/index.html', '/mori.svg', ...files]))
      },
    },
    {
      name: 'moriboard-rooms',
      configureServer(server) {
        server.middlewares.use(createAccountApi())
        server.middlewares.use(createPenApi())
        server.middlewares.use(createRoomApi())
      },
      configurePreviewServer(server) {
        server.middlewares.use(createAccountApi())
        server.middlewares.use(createPenApi())
        server.middlewares.use(createRoomApi())
      },
    },
  ],
  resolve: {
    alias: {
      '@excalidraw/math': resolve('packages/excalidraw/math/index.ts'),
      '@drawnix/drawnix': resolve('packages/drawnix/src'),
      '@plait-board/react-board': resolve('packages/react-board/src'),
      '@plait-board/react-text': resolve('packages/react-text/src'),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 7281,
    strictPort: true,
    fs: {
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem}',
        '**/.git/**',
        '**/.mori-data/**',
        '**/test-results-rooms-data/**',
      ],
    },
    watch: { ignored: ['**/.mori-data/**', '**/test-results-rooms-data/**'] },
  },
  preview: { host: '127.0.0.1', port: 7282, strictPort: true },
  build: { chunkSizeWarningLimit: 2200 },
})

// Install just the entry graph. Extra tools and fonts are cached on demand.
// An update waits for open tabs to close before removing their old assets.
function offlineWorker(version: string, files: string[]) {
  return String.raw`
const prefix = 'moriboard-shell-'
const name = prefix + ${JSON.stringify(version)}
const shell = ${JSON.stringify(files)}
self.addEventListener('install', event => {
  event.waitUntil(caches.open(name).then(cache => cache.addAll(shell.map(path =>
    new Request(path, {credentials:'omit', cache:path.startsWith('/assets/') ? 'force-cache' : 'no-cache'})
  ))))
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== name).map(key => caches.delete(key)))
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.search ||
      request.headers.has('range') || request.headers.has('authorization')) return
  if (request.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html')) {
    event.respondWith(fetch(request).catch(async error => {
      const saved = await caches.match('/index.html', {cacheName:name})
      if (!saved) throw error
      return saved
    }))
    return
  }
  if (!/^\/(?:mori\.svg|assets\/[\w.-]+\.(?:css|js|svg|png)|fonts\/[\w-]+\/[\w-]+\.woff2)$/.test(url.pathname)) return
  event.respondWith((async () => {
    const cache = await caches.open(name).catch(() => null)
    if (!cache) return fetch(request)
    // Proxy Vary: Origin/Accept-Encoding can differ between installation
    // and a module request. Only public, same-origin build assets reach here.
    const saved = await cache.match(request, {ignoreVary:true})
    if (saved) return saved
    const response = await fetch(request)
    if (response.status === 200 && response.type === 'basic' && !response.redirected &&
        !/no-store|private/i.test(response.headers.get('cache-control') || '')) {
      event.waitUntil(cache.put(request, response.clone()).catch(() => {}))
    }
    return response
  })())
})
`
}
