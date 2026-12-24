import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

async function start(t, mode, pens='off') {
  const directory = await mkdtemp(join(tmpdir(), 'mori-server-'))
  const env = { ...process.env, NODE_ENV: 'production', MORI_HOST: '127.0.0.1', MORI_PORT: '0', MORI_DATA_DIR: directory, MORI_PENS:pens }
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

test('encrypted pens work independently of rooms, with bounded writes and revision checks',async t=>{
  const {url,directory,create}=await start(t,'off','on')
  const token='a'.repeat(64)
  const cipher='b'.repeat(56)
  const post=async(action,data,origin=url.slice(0,-1))=>fetch(url+'api/pens/'+action,{
    method:'POST',headers:{'Content-Type':'application/json',origin},body:JSON.stringify({token,...data}),
  })
  assert.equal((await create('{"children":[]}')).status,403)
  assert.equal((await post('read',{})).status,404)
  assert.equal((await post('create',{cipher,base:0},'https://example.com')).status,403)
  assert.equal((await post('create',{cipher:'x'.repeat(140000),base:0})).status,413)
  assert.equal((await post('create',{cipher,base:0})).status,201)
  assert.equal((await post('create',{cipher,base:0})).status,409)
  const [file]=await readdir(join(directory,'pens'))
  assert.ok(!file.includes(token))
  assert.deepEqual(JSON.parse(await readFile(join(directory,'pens',file),'utf8')),{revision:1,cipher})
  assert.equal((await post('read',{token:'e'.repeat(64)})).status,404)
  assert.deepEqual(await (await post('read',{base:1})).json(),{revision:1})
  const writes=await Promise.all(['j','k'].map(ch=>post('write',{cipher:ch.repeat(80),base:1})))
  assert.deepEqual(writes.map(r=>r.status).sort(),[200,409])
  assert.equal((await post('delete',{base:1})).status,409)
  assert.equal((await post('delete',{base:2})).status,200)
  assert.deepEqual(await readdir(join(directory,'pens')),[])
})

test('disabled cloud storage leaves the data directory untouched',async t=>{
  const {url,directory}=await start(t,'on')
  assert.equal((await fetch(url+'api/pens/create',{method:'POST'})).status,403)
  assert.deepEqual(await readdir(directory),[])
})
