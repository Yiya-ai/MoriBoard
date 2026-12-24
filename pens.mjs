import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const limit = 128 * 1024
const json = { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' }

// Only opaque encrypted presets belong here. Never use room identifiers or
// accept a storage path from the caller. This store has a single Node writer.
export function createPenApi(
  directory = join(process.env.MORI_DATA_DIR || '.mori-data', 'pens'),
  enabled = (process.env.MORI_PENS ?? (process.env.NODE_ENV === 'production' ? 'off' : 'on')) === 'on',
) {
  let windowStart = 0
  let created = 0
  return async (req, res, next) => {
    if (!req.url?.startsWith('/api/pens/')) return next()
    const send = (status, data = {}) => {
      res.writeHead(status, json)
      res.end(JSON.stringify(data))
    }
    if (!enabled) return send(403)
    const action = req.url.slice('/api/pens/'.length)
    if (!['create','read','write','delete'].includes(action)) return send(404)
    if (req.method !== 'POST' || req.headers['content-type']?.split(';')[0] !== 'application/json') return send(400)
    const origin = req.headers.origin
    if (origin && (!URL.canParse(origin) || new URL(origin).host !== req.headers.host)) return send(403)
    try {
      let bytes = 0
      const chunks = []
      for await (const chunk of req) {
        bytes += chunk.length
        if (bytes > limit) return send(413)
        chunks.push(chunk)
      }
      const data = JSON.parse(Buffer.concat(chunks).toString())
      if (typeof data?.token !== 'string' || !/^[a-f0-9]{64}$/.test(data.token)) return send(400)
      const file = join(directory,createHash('sha256').update(data.token).digest('hex') + '.json')
      const exists = existsSync(file)
      if (action !== 'create' && !exists) return send(404)
      if (action === 'create' && exists) return send(409)
      const state = exists ? JSON.parse(readFileSync(file,'utf8')) : {revision:0}
      if (action === 'read') return send(200,data.base === state.revision ? {revision:state.revision} : state)
      if (state.revision !== data.base) return send(409)
      if (action === 'delete') {
        unlinkSync(file)
        return send(200)
      }
      const {cipher} = data
      if (typeof cipher !== 'string' || cipher.length < 40 || !/^[\w-]+$/.test(cipher)) return send(400)
      if (!exists) {
        if (Date.now()-windowStart >= 60000) { windowStart = Date.now(); created = 0 }
        if (created >= 30) return send(429)
        mkdirSync(directory,{recursive:true,mode:0o700})
        if (readdirSync(directory).length >= 1024) return send(507)
        created++
      }
      const revision = state.revision + 1
      writeFileSync(file+'.tmp',JSON.stringify({revision,cipher}),{mode:0o600})
      renameSync(file+'.tmp',file)
      return send(exists ? 200 : 201,{revision})
    } catch (error) {
      return send(error instanceof SyntaxError ? 400 : 500)
    }
  }
}
