import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

async function start(t, mode) {
  const directory = await mkdtemp(join(tmpdir(), 'mori-server-'))
  const env = { ...process.env, NODE_ENV: 'production', MORI_HOST: '127.0.0.1', MORI_PORT: '0', MORI_DATA_DIR: directory }
  if (mode) env.MORI_ROOMS = mode
  else delete env.MORI_ROOMS
  const child = spawn(process.execPath, ['serve.mjs'], { env, stdio: ['ignore','pipe','inherit'] })
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const stopped = once(child, 'exit')
      child.kill()
      await stopped
    }
    await rm(directory, { recursive: true, force: true })
  })
  const [chunk] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(10000) })
  const url = chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0]
  assert.ok(url)
  const create = (body, origin=url.slice(0,-1)) => fetch(url+'api/rooms/create', {
    method:'POST', headers:{'Content-Type':'application/json; charset=utf-8', origin}, body,
  })
  return {directory, url, create}
}

test('production serves the build and disables anonymous room creation by default', async t => {
  const {directory,url,create} = await start(t)
  const response = await create('{"children":[]}')
  assert.equal(response.status,403)
  assert.match((await response.json()).error,/未启用协作/)
  assert.deepEqual(await readdir(directory),[])
  assert.equal((await fetch(url+'healthz')).status, 200)
  const home = await fetch(url)
  assert.equal(home.status,200)
  const asset = (await home.text()).match(/src="\/(assets\/[^"]+\.js)"/)[1]
  const js = await fetch(url+asset,{method:'HEAD'})
  assert.equal(js.status,200)
  assert.match(js.headers.get('cache-control'),/immutable/)
  assert.equal(await js.text(),'')
  assert.equal((await fetch(url+'README.md')).status,404)
})

test('enabled room API handles invalid JSON and accepts UTF-8 clients',async t=>{
  const {create} = await start(t,'on')
  assert.equal((await create('{')).status,400)
  assert.equal((await create('{"children":[]}','https://example.com')).status,400)
  const response=await create('{"children":[]}')
  assert.equal(response.status,201)
  assert.match((await response.json()).token,/^[a-f0-9]{32}$/)
})
