import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAccountApi } from '../accounts.mjs'

const credentials = () => ({ username:'白板用户', password:randomBytes(20).toString('hex') })
const cipher = () => randomBytes(64).toString('base64url')

async function fixture(t, enabled=true) {
  const directory = await mkdtemp(join(tmpdir(),'moriboard-accounts-'))
  let api = createAccountApi(directory, enabled ?? undefined)
  const server = createServer((req,res)=>api(req,res,()=>res.writeHead(404).end()))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{
    await new Promise(resolve=>server.close(resolve))
    await rm(directory,{recursive:true,force:true})
  })
  const url = 'http://127.0.0.1:' + server.address().port
  const origin = url.replace('http:','https:')
  const post = async(action, body={}, cookie='', headers={})=>{
    const response = await fetch(url+'/api/account/'+action,{
      method:'POST', headers:{origin,'Content-Type':'application/json',cookie,...headers},body:JSON.stringify(body),
    })
    assert.equal(response.headers.get('cache-control'),'no-store')
    const setCookie = response.headers.get('set-cookie')
    const value = await response.json()
    if(!response.ok)assert.match(value.error,/\p{Script=Han}/u)
    return { status:response.status,value,setCookie,cookie:setCookie?.split(';')[0] }
  }
  return { directory, url, post, restart:()=>{api=createAccountApi(directory, enabled ?? undefined)} }
}

test('registration, encrypted snapshots, CAS and login survive service restart',async t=>{
  const {post,restart,directory}=await fixture(t)
  const input=credentials()
  const reg=await post('register',input)
  assert.equal(reg.status,201)
  const {id,salt}=reg.value
  assert.match(id,/^[a-f0-9]{32}$/)
  assert.match(salt,/^[a-f0-9]{32}$/)
  assert.deepEqual(Object.keys(reg.value).sort(),['id','salt','username'])
  assert.match(reg.setCookie,/^__Host-mori-account=/)
  assert.match(reg.setCookie,/Path=\/; HttpOnly; SameSite=Strict; Max-Age=2592000; Secure/)
  assert.equal((await post('register',input)).status,409)
  const [file]=await readdir(directory)
  const text=await readFile(join(directory,file),'utf8')
  assert.ok(!text.includes(input.password))
  assert.ok(!text.includes(reg.cookie.split('=')[1]))
  assert.notEqual(JSON.parse(text).passwordSalt,salt)
  assert.deepEqual((await post('read',{id,base:0},reg.cookie)).value,{revision:0})
  const data=cipher()
  assert.deepEqual((await post('write',{id,base:0,data},reg.cookie)).value,{revision:1})
  restart()
  assert.deepEqual((await post('session',{},reg.cookie)).value,reg.value)
  const login=await post('login',input)
  assert.deepEqual(login.value,reg.value)
  assert.notEqual(login.cookie,reg.cookie)
  assert.deepEqual((await post('read',{id,base:0},login.cookie)).value,{revision:1,data})
  assert.deepEqual((await post('read',{id,base:1},login.cookie)).value,{revision:1})
  const updates=[cipher(),cipher()]
  const writes=await Promise.all([reg,login].map((device,i)=>post('write',{id,base:1,data:updates[i]},device.cookie)))
  assert.deepEqual(writes.map(r=>r.status).sort(),[200,409])
  assert.deepEqual((await post('read',{id,base:1},reg.cookie)).value,
    {revision:2,data:updates[writes.findIndex(r=>r.status===200)]})
  const logout=await post('logout',{id},reg.cookie)
  assert.equal(logout.status,200)
  assert.match(logout.setCookie,/Max-Age=0/)
  assert.equal((await post('session',{},reg.cookie)).status,401)
  assert.equal((await post('session',{},login.cookie)).status,200)
  assert.equal((await post('delete',{id,password:credentials().password},login.cookie)).status,401)
  assert.equal((await post('delete',{id,password:input.password},login.cookie)).status,200)
  assert.equal((await post('session',{},login.cookie)).status,401)
  assert.deepEqual(await readdir(directory),[])
})

test('requests are bound to both the browser session and the selected account',async t=>{
  const {post}=await fixture(t)
  const input=credentials()
  const reg=await post('register',input)
  const other=await post('register',{...credentials(),username:'demo_two'})
  const {id}=reg.value
  assert.equal((await post('login',credentials())).status,401)
  for(const action of ['read','write','delete','logout']){
    const data={id,base:0,data:cipher(),password:input.password}
    assert.equal((await post(action,data)).status,401)
    assert.equal((await post(action,data,other.cookie)).status,403)
  }
  assert.equal((await post('write',{id,base:0,data:'invalid'},reg.cookie)).status,400)
  assert.equal((await post('write',{id,base:0,data:'x'.repeat(11*1024*1024+1)},reg.cookie)).status,413)
  assert.deepEqual((await post('read',{id,base:0},reg.cookie)).value,{revision:0})
})

test('account service requires site origin, bounded JSON and an enabled service',async t=>{
  const {post,directory}=await fixture(t)
  for(const origin of ['', 'null', 'https://example.com'])
    assert.equal((await post('register',credentials(),'',{origin})).status,403)
  assert.equal((await post('register',credentials(),'',{'Content-Type':'text/plain'})).status,400)
  assert.equal((await post('register',{...credentials(),password:'short'})).status,400)
  assert.equal((await post('register',{...credentials(),username:'a/b'})).status,400)
  assert.equal((await post('register',{...credentials(),username:'X'.repeat(5000)})).status,413)
  assert.deepEqual(await readdir(directory),[])
  const disabled=await fixture(t,false)
  assert.equal((await disabled.post('register',credentials())).status,403)
  assert.deepEqual(await readdir(disabled.directory),[])
})

test('parallel requests cannot create two independent accounts with the same name',async t=>{
  const {post}=await fixture(t)
  const input=credentials()
  const registrations=await Promise.all([post('register',input),post('register',input)])
  assert.deepEqual(registrations.map(r=>r.status).sort(),[201,409])
  const winner=registrations.find(r=>r.status===201)
  assert.deepEqual((await post('session',{},winner.cookie)).value,winner.value)
})

test('production requires HTTPS and explicit enablement, local HTTP is limited to development',async t=>{
  const original={env:process.env.NODE_ENV,enable:process.env.MORI_ACCOUNTS}
  try{
    delete process.env.MORI_ACCOUNTS
    process.env.NODE_ENV='production'
    const off=await fixture(t,null)
    assert.equal((await off.post('session')).status,403)
    process.env.MORI_ACCOUNTS='on'
    const production=await fixture(t,null)
    assert.equal((await production.post('session')).status,401)
    assert.equal((await production.post('session',{},'',{origin:production.url})).status,403)
    process.env.NODE_ENV='development'
    const local=await fixture(t)
    const user=await local.post('register',credentials(),'',{origin:local.url})
    assert.equal(user.status,201)
    assert.match(user.setCookie,/^mori-account-local=/)
    assert.doesNotMatch(user.setCookie,/; Secure/)
    assert.equal((await local.post('session',{},user.cookie,{origin:local.url})).status,200)
  }finally{
    if(original.env===undefined)delete process.env.NODE_ENV
    else process.env.NODE_ENV=original.env
    if(original.enable===undefined)delete process.env.MORI_ACCOUNTS
    else process.env.MORI_ACCOUNTS=original.enable
  }
})
