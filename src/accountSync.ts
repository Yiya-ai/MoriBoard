import localforage from 'localforage'
import {useSyncExternalStore} from 'react'
import {accountId,activeId,applySettings,configChanged,profileKey,settingsOf,syncable} from './profile'
import {AccountError,request,seal,unlock,unseal,type Profile} from './accountVault'
import {equal,equivalent,reconcile,type Snapshot} from './cloudMerge'
import {exportCollections,collectionDB} from './Assets'
import {originalsOf,portableBackup,workspaceDB} from './storage'
import {savePapers} from './originals'
import {validateSpace} from './validate'
import {page,type Space} from './scene'

type Checkpoint={revision:number;base:Snapshot}
type Identity={username:string;key:CryptoKey}
type Pull={revision:number;data?:string}
const meta=localforage.createInstance({name:'MoriAccountState',storeName:'profiles',driver:localforage.INDEXEDDB})
const identity=(id:string)=>'identity:'+id
const last=(id:string)=>'checkpoint:'+id
const accountOpen='mori-account-open'
export const openAccount=()=>window.dispatchEvent(new Event(accountOpen))
export const statusText=(e:unknown)=>e instanceof Error && /[\u4e00-\u9fff]/.test(e.message)?e.message:
  '连接失败，已保留本机内容，请检查网络后重试'

type Status={username:string;message:string;busy:boolean;expired:boolean;time:number;conflicts:number}
let state:Status={username:'',message:accountId?'准备同步':'仅保存在本机',busy:false,expired:false,time:0,conflicts:0}
const subscribers=new Set<()=>void>()
function subscribe(fn:()=>void){subscribers.add(fn);return ()=>{subscribers.delete(fn)}}
function report(next:Partial<Status>){
  state={...state,...next}
  subscribers.forEach(fn=>fn())
}
export const useAccount=()=>useSyncExternalStore(subscribe,()=>state)

async function capture(space:Space):Promise<Snapshot>{
  const collections=await exportCollections(space.boards.map(b=>b.id))
  const backup=await portableBackup(space,collections)
  if(backup.omitted)throw Error('原始文件合计过大，本次同步暂停，请先导出备份')
  const {originals,...snapshot}=JSON.parse(backup.data)
  for(const {id,kind,data} of originals??[]){
    const paper=snapshot.boards.find((b:{id:string})=>b.id===id)
    if(paper)paper.original={kind,data}
  }
  snapshot.settings=settingsOf(accountId)
  return snapshot
}
function restore(snapshot:Snapshot):Space{
  validateSpace(snapshot)
  for(const [key,value] of Object.entries(snapshot.settings)){
    if(!syncable(key)||typeof value!=='string')throw Error('云端工具栏配置无效')
    if(['mori-preference','mori-tool'].includes(key))JSON.parse(value)
  }
  const originals=originalsOf(snapshot.boards.flatMap(b=>b.original?[{...b.original,id:b.id}]:[]),
    new Map(snapshot.boards.map(b=>[b.id,b.id])))
  return {
    version:1,grid:snapshot.grid,current:snapshot.current,notes:snapshot.notes,
    boards:snapshot.boards.map(({original:_original,...b})=>({...b,source:originals.get(b.id)})),
  }
}
async function saveCollections(id:string,snapshot:Snapshot){
  const db=collectionDB(id)
  const {favorites,frames}=snapshot.collections
  const groups=new Map(frames.map(row=>[row.boardId,row.slides]))
  await db.setItem('favorites',favorites)
  for(const board of snapshot.boards){
    const slides=groups.get(board.id)
    if(slides)await db.setItem('frames:'+board.id,slides)
    else await db.removeItem('frames:'+board.id)
  }
}
async function activate(profile:Profile,key:CryptoKey,seed?:Snapshot){
  const {id,username}=profile
  const db=workspaceDB(id)
  if(!(await db.getItem('workspace-v1'))){
    const remote=await request<Pull>('read',{id,base:0})
    const first=remote.data?await unseal(remote.data,key,id):seed
    const blank=page('我的画布')
    const space:Space=first?restore(first):{version:1,current:blank.id,boards:[blank],notes:[],grid:false}
    if(first){
      await saveCollections(id,first)
      applySettings(id,first.settings)
    }
    await savePapers(space.boards,boards=>db.setItem('workspace-v1',{...space,boards}))
    if(remote.revision && first)await meta.setItem(last(id),{revision:remote.revision,base:first})
  }
  // CryptoKey is non-extractable and structured-cloned by IndexedDB. Neither
  // the password nor a copy of the server session is written to web storage.
  await meta.setItem(identity(id),{key,username})
  localStorage.setItem(profileKey,id)
  location.reload()
}
export async function signIn(action:'login'|'register',username:string,password:string,copy:boolean,space:Space){
  if(!window.isSecureContext || !crypto.subtle)throw Error('登录需要 HTTPS 或本机地址')
  if(accountId && !state.username)throw Error('请先退出当前账号，再重新登录')
  const seed=action==='register' && copy?await capture(space):undefined
  const profile=await request<Profile>(action,{username,password})
  if(accountId && accountId!==profile.id)throw Error('请先退出当前账号，再切换用户')
  await activate(profile,await unlock(password,profile.salt),seed)
}
let stopSync=()=>{}
let drain:undefined|(()=>Promise<void>)
export async function signOut(){
  if(!state.expired)await drain?.()
  try{await request('logout',{id:accountId})}
  catch(e){if(!(e instanceof AccountError && e.status===401))throw e}
  stopSync()
  await meta.removeItem(identity(accountId))
  localStorage.removeItem(profileKey)
  location.reload()
}

let changes=0
let schedule:((delay:number)=>void)|undefined
export function markDirty(){
  if(!accountId)return
  changes++
  if(!state.expired && !state.busy && state.message!=='等待同步')report({message:navigator.onLine?'等待同步':'离线 · 已保存到本机'})
  schedule?.(1500)
}
export const syncNow=()=>schedule?.(0)
type Editor={
  space:()=>Space
  replace:(space:Space,resetTools:boolean)=>void
  flush:()=>Promise<void>
  open:()=>void
}
export function attachAccount(editor:Editor){
  window.addEventListener(accountOpen,editor.open)
  let timer:number|undefined,stopped=false,running=false,completed=-1
  let user:Identity|null=null
  let checkpoint:Checkpoint|null=null
  const pressed=new Set<number>()
  const down=(e:PointerEvent)=>pressed.add(e.pointerId)
  const up=(e:PointerEvent)=>pressed.delete(e.pointerId)
  const idle=()=>!pressed.size && !document.querySelector('[contenteditable=true]:focus,textarea:focus,input:focus,.pane.assets')
  const unchanged=(version:number)=>!stopped && changes===version && activeId()===accountId
  function later(delay:number){
    window.clearTimeout(timer)
    if(!stopped && accountId && !state.expired)timer=window.setTimeout(run,delay)
  }
  async function run(){
    if(stopped || running || state.expired)return
    if(document.hidden || pressed.size){later(2000);return}
    running=true
    const version=changes
    let delay=12000
    try{
      if(!user){
        user=await meta.getItem<Identity>(identity(accountId))
        checkpoint=await meta.getItem<Checkpoint>(last(accountId))
        if(!user)throw new AccountError(401,'请重新登录以继续同步')
        report({username:user.username})
      }
      if(!navigator.onLine){report({message:'离线 · 已保存到本机'});return}
      if(completed!==version)report({busy:true,message:'正在同步…'})
      const remote=await request<Pull>('read',{id:accountId,base:checkpoint?.revision??0})
      if(!unchanged(version)){delay=1200;return}
      if(!remote.data && completed===version && checkpoint?.revision===remote.revision){
        report({time:Date.now(),message:'已同步'})
        return
      }
      if(!remote.data && remote.revision!==(checkpoint?.revision??0))throw Error('云端版本异常，已暂停覆盖')
      if(!state.busy)report({busy:true,message:'正在同步…'})
      await editor.flush()
      const local=await capture(editor.space())
      const other=remote.data?await unseal(remote.data,user.key,accountId):checkpoint?.base
      if(remote.data && other)restore(other)
      const {merged,conflicts}=other && remote.data?reconcile(checkpoint?.base,local,other):{merged:local,conflicts:0}
      const needApply=!equivalent(merged,local)
      const space=needApply?restore(merged):null
      if(!unchanged(version) || (needApply&&!idle())){report({message:'编辑结束后继续同步'});delay=1600;return}
      let revision=remote.revision
      if(!other || !equivalent(merged,other)){
        const data=await seal(merged,user.key,accountId)
        if(!unchanged(version)){delay=1200;return}
        const saved=await request<Pull>('write',{id:accountId,base:revision,data})
        revision=saved.revision
        // The user can keep writing while the server acknowledges the upload.
        // Remember our own accepted edit so the next pass won't fork it. If
        // remote changes are still pending, pull again against that local edit.
        if(!stopped && (!unchanged(version) || (needApply&&!idle()))){
          checkpoint=needApply?{revision:0,base:local}:{revision,base:merged}
          await meta.setItem(last(accountId),checkpoint)
          report({message:'等待同步'})
          delay=1200
          return
        }
      }
      if(!unchanged(version) || (needApply&&!idle())){report({message:'等待同步'});delay=1200;return}
      if(space){
        if(!equal(merged.collections,local.collections))await saveCollections(accountId,merged)
        if(!unchanged(version)){delay=1200;return}
        const reset=!equal(merged.settings,local.settings)
        if(reset)applySettings(accountId,merged.settings)
        editor.replace(space,reset)
        await editor.flush()
      }
      const next={revision,base:merged}
      await meta.setItem(last(accountId),next)
      checkpoint=next
      completed=version
      report({time:Date.now(),message:'已同步',conflicts:state.conflicts+conflicts})
    }catch(e){
      const expired=e instanceof AccountError && (e.status===401||e.status===403)
      if(e instanceof AccountError && e.status===409)delay=500
      report({expired,message:expired?'登录已过期，请重新登录':statusText(e)})
    }finally{
      running=false
      if(changes!==version && !state.expired){delay=1500;report({message:navigator.onLine?'等待同步':'离线 · 已保存到本机'})}
      if(state.busy)report({busy:false})
      later(delay)
    }
  }
  const resume=()=>{pressed.clear();later(100)}
  const offline=()=>report({message:'离线 · 已保存到本机'})
  if(accountId){
    window.addEventListener('pointerdown',down,true)
    window.addEventListener('pointerup',up,true)
    window.addEventListener('pointercancel',up,true)
    window.addEventListener('online',resume)
    window.addEventListener('offline',offline)
    window.addEventListener(configChanged,markDirty)
    document.addEventListener('visibilitychange',resume)
    schedule=later
    drain=async()=>{
      window.clearTimeout(timer)
      // A save may still be inside the debounce window when logout is tapped.
      while(running && !stopped)await new Promise(resolve=>setTimeout(resolve,50))
      if(!stopped && completed!==changes && !state.expired)await run()
      if(!state.expired && completed!==changes)throw Error('还有内容仅保存在本机，请联网同步成功后再退出')
    }
    later(200)
  }
  stopSync=()=>{
    stopped=true
    window.clearTimeout(timer)
    schedule=undefined
    drain=undefined
    window.removeEventListener(accountOpen,editor.open)
    window.removeEventListener('pointerdown',down,true)
    window.removeEventListener('pointerup',up,true)
    window.removeEventListener('pointercancel',up,true)
    window.removeEventListener('online',resume)
    window.removeEventListener('offline',offline)
    window.removeEventListener(configChanged,markDirty)
    document.removeEventListener('visibilitychange',resume)
  }
  return stopSync
}
