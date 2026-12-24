import { defineConfig } from 'vite'
import { resolve } from 'node:path'
import { createPenApi } from './pens.mjs'
import { createRoomApi } from './rooms.mjs'

export default defineConfig({
  plugins: [
    {
      name: 'moriboard-rooms',
      configureServer(server) {
        server.middlewares.use(createPenApi())
        server.middlewares.use(createRoomApi())
      },
      configurePreviewServer(server) {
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
