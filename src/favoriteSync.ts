import { preferences,accountId,prefKey } from './profile.ts'
import {useSyncExternalStore} from 'react'
import {favoritesKey,importPresets,mergePens,parseFavorites,presetFile,readFavorites,samePens,type Favorite} from './penPresets'

type Link = {code:string; id:string; revision:number}
const checkpointKey='mori-pen-checkpoint-v1'
type Status = {connected:boolean; busy:boolean; message:string}
// Only a non-authorizing fingerprint and last common styles persist between
// visits. A different library taking over this origin pauses older tabs.
function checkpoint():{id:string;revision:number;base:Favorite[]}|undefined{
  const raw=preferences.getItem(checkpointKey)
  if(!raw)return
  const state=JSON.parse(raw)
  return {...state,base:importPresets(presetFile(state.base))}
}
function currentPens():Favorite[]{
  const raw=preferences.getItem(favoritesKey)
  if(raw===null)return []
  return importPresets(presetFile(JSON.parse(raw)))
}
const linkKey='mori-pen-session-v1'
const listeners=new Set<()=>void>()
let items=readFavorites()
function subscribe(fn:()=>void){
  listeners.add(fn)
  return ()=>{listeners.delete(fn)}
}
function notify(){listeners.forEach(fn=>fn())}
export const useFavorites=()=>useSyncExternalStore(subscribe,()=>items)
export const usePenSync=()=>useSyncExternalStore(subscribe,()=>status)

function restore():Link|undefined{
  try{
    const saved=JSON.parse(sessionStorage.getItem(linkKey)||'null')
    if(saved && saved.id===checkpoint()?.id && validCode(saved.code) && Number.isSafeInteger(saved.revision) && saved.revision>0)
      return saved
  }catch { /* Local pens work even if browser storage is unavailable. */ }
}
let link=accountId?undefined:restore()
let status:Status={connected:!!link,busy:false,message:''}
let timer:number|undefined
function schedule(delay:number){
  window.clearTimeout(timer)
  if(link)timer=window.setTimeout(()=>void synchronize(),delay)
}

function store(next:Favorite[]){
  const clean=parseFavorites(JSON.stringify(next))
  if(clean.length!==next.length)throw new Error('请检查画笔参数与名称')
  try{preferences.setItem(favoritesKey,JSON.stringify(clean))}
  catch{throw new Error('无法保存到此浏览器，请检查可用空间')}
  items=clean
  notify()
}
export function saveFavorites(next:Favorite[]){
  store(next)
  if(link){
    status={...status,message:'等待同步'}
    notify()
    schedule(300)
  }
}

function encode(bytes:Uint8Array){
  let text=''
  for(const n of bytes)text+=String.fromCharCode(n)
  return btoa(text).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
}
function decode(text:string){
  return Uint8Array.from(atob(text.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))
}
function validCode(code:string){
  return /^MP1-[A-Za-z0-9_-]{43}$/.test(code) && encode(decode(code.slice(4)))===code.slice(4)
}

async function openStore(code:string){
  if(!validCode(code))throw new Error('同步码格式有误，请复制完整的同步码')
  const raw=decode(code.slice(4))
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt'])
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',raw))
  const token=Array.from(digest,n=>n.toString(16).padStart(2,'0')).join('')
  async function read(cipher:string){
    const bytes=decode(cipher)
    const text=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},key,bytes.slice(12))
    return importPresets(new TextDecoder().decode(text))
  }
  async function send(action:'create'|'write'|'read'|'delete',base:number,pens?:Favorite[]){
    let cipher:string|undefined
    if(pens){
      const iv=crypto.getRandomValues(new Uint8Array(12))
      const plain=new TextEncoder().encode(presetFile(pens))
      const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,plain)
      const bytes=new Uint8Array(iv.length+data.byteLength)
      bytes.set(iv)
      bytes.set(new Uint8Array(data),iv.length)
      cipher=encode(bytes)
    }
    const res=await fetch('/api/pens/'+action,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,base,cipher}),
      signal:AbortSignal.timeout(12000),credentials:'omit',redirect:'error',
    })
    if(res.status===403)throw new Error('此站点未开启常用笔同步')
    if(res.status===404)throw new Error('找不到云端预设，请检查同步码和站点')
    if(res.status===409)throw new Error('云端刚有更新，请再次同步')
    if(res.status===429 || res.status===507)throw new Error('同步空间暂不可用，请稍后再试')
    if(!res.ok)throw new Error('云端暂不可用，本机预设已保留')
    return await res.json() as {revision:number;cipher?:string}
  }
  const id=encode(new Uint8Array(await crypto.subtle.digest('SHA-256',digest)))
  return {send,read,id}
}

export function syncCode(){return link?.code??''}
export function disconnect(){
  if(status.busy)return
  sessionStorage.removeItem(linkKey)
  link=undefined
  schedule(0)
  status={connected:false,busy:false,message:'已断开，本机保留常用笔'}
  notify()
}

export async function synchronize(action:'create'|'join'|'sync'|'delete'='sync',input=''){
  if(accountId || status.busy || (!link && (action==='sync'||action==='delete')) || (link && (action==='create'||action==='join')))return
  if(action==='sync' && document.hidden){schedule(20000);return}
  status={connected:!!link,busy:true,message:'同步中…'}
  notify()
  let delay=20000
  let message='已同步'
  try{
    if(!globalThis.crypto?.subtle)throw new Error('请通过 HTTPS 或本机地址开启同步')
    const code=link?.code??(action==='create'?'MP1-'+encode(crypto.getRandomValues(new Uint8Array(32))):input.trim())
    const {send,read,id}=await openStore(code)
    const start=checkpoint()
    function guard(){
      if((link && id!==start?.id) || start?.id!==checkpoint()?.id){
        sessionStorage.removeItem(linkKey)
        link=undefined
        throw new Error('本机同步库已变更，当前标签页已断开')
      }
    }
    guard()
    const previous=start?.id===id && preferences.getItem(favoritesKey)!==null ? start : undefined
    const base=previous?.base??[]
    let revision=previous?.revision??0
    if(action==='delete'){
      await send('delete',link!.revision)
      sessionStorage.removeItem(linkKey)
      link=undefined
      message='云端副本已删除，本机常用笔已保留'
    }else{
      let remote=base
      if(action!=='create'){
        const res=await send('read',revision)
        if(res.revision!==revision){
          if(!res.cipher)throw new Error('同步数据不完整')
          remote=await read(res.cipher)
          revision=res.revision
        }
      }
      // Read after network I/O. Edits made during the upload are merged
      // once more locally and sent in the next pass, never overwritten.
      guard()
      if(previous && preferences.getItem(favoritesKey)===null)throw new Error('本机存储已变化，稍后重试')
      const snapshot=currentPens()
      const merged=mergePens(base,snapshot,remote)
      if(action==='create'||!samePens(merged,remote)){
        const result=await send(action==='create'?'create':'write',revision,merged)
        revision=result.revision
      }
      guard()
      if(start?.id===id && (checkpoint()?.revision??0)>revision)throw new Error('云端刚有更新，请再次同步')
      const latest=preferences.getItem(favoritesKey)===null ? snapshot : currentPens()
      const next=samePens(latest,snapshot)?merged:mergePens(snapshot,latest,merged)
      if(preferences.getItem(favoritesKey)===null || !samePens(latest,next))store(next)
      else items=latest
      if(start?.id!==id || start.revision!==revision){
        preferences.setItem(checkpointKey,JSON.stringify({id,revision,base:merged}))
      }
      link={code,id,revision}
      sessionStorage.setItem(linkKey,JSON.stringify(link))
      if(!samePens(next,merged)){message='等待同步';delay=300}
    }
  }catch(error){
    message=error instanceof Error && /[\u4e00-\u9fff]/.test(error.message)
      ? error.message : '同步失败，已保留本机预设，请检查网络后重试'
    if(message.startsWith('云端刚有更新'))delay=1200
  }finally{
    status={connected:!!link,busy:false,message}
    notify()
    schedule(delay)
  }
}

window.addEventListener('storage',event=>{
  if(event.key===checkpointKey && link && !status.busy && checkpoint()?.id!==link.id)disconnect()
  if(event.key!==prefKey(favoritesKey) && event.key!==null)return
  items=readFavorites()
  notify()
  if(event.key)schedule(400)
})
window.addEventListener('online',()=>schedule(50))
document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule(100)})
schedule(300)
