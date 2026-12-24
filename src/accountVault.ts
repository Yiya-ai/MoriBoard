import type {Snapshot} from './cloudMerge'

export type Profile={id:string; username:string;salt:string}
export class AccountError extends Error{
  status:number
  constructor(status:number,message:string){super(message);this.status=status}
}
export async function request<T>(action:string,fields:Record<string,unknown>):Promise<T>{
  const response=await fetch('/api/account/'+action,{
    method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(fields),signal:AbortSignal.timeout(45000),
  })
  if(!response.ok){
    const data=await response.json().catch(()=>({}))
    throw new AccountError(response.status,data.error || (response.status===413?'云端容量不足，内容已保留在本机':'账号服务暂时不可用'))
  }
  return response.json()
}
const utf8=new TextEncoder()
const maxBytes=64*1024*1024
export async function unlock(password:string,salt:string){
  const seed=await crypto.subtle.importKey('raw',utf8.encode(password),'PBKDF2',false,['deriveKey'])
  return crypto.subtle.deriveKey({name:'PBKDF2',salt:utf8.encode('MoriBoard.v1:'+salt),iterations:600000,hash:'SHA-256'},
    seed,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
function encode(bytes:Uint8Array){
  const parts:string[]=[]
  for(let i=0;i<bytes.length;i+=16384)parts.push(String.fromCharCode(...bytes.subarray(i,i+16384)))
  return btoa(parts.join('')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
}
export async function seal(snapshot:Snapshot,key:CryptoKey,id:string){
  const raw=new Blob([JSON.stringify(snapshot)])
  if(raw.size>maxBytes)throw Error('工作区超过 64 MiB，请先导出较大的画布')
  const gzip=typeof CompressionStream!=='undefined'
  const data=gzip?await new Response(raw.stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer():await raw.arrayBuffer()
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:utf8.encode(id)},key,data)
  const bytes=new Uint8Array(13+encrypted.byteLength)
  bytes[0]=gzip?1:0
  bytes.set(iv,1)
  bytes.set(new Uint8Array(encrypted),13)
  const result=encode(bytes)
  if(result.length>11*1024*1024)throw Error('加密工作区超过 11 MiB，暂时仅保存在本机')
  return result
}
export async function unseal(data:string,key:CryptoKey,id:string):Promise<Snapshot>{
  const bytes=Uint8Array.from(atob(data.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))
  const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(1,13),additionalData:utf8.encode(id)},key,bytes.slice(13))
  if(bytes[0]===0)return JSON.parse(new TextDecoder().decode(raw))
  if(bytes[0]!==1 || typeof DecompressionStream==='undefined')throw Error('请更新浏览器以读取压缩工作区')
  const reader=new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  const parts:BlobPart[]=[]
  let total=0
  for(;;){
    const {done,value}=await reader.read()
    if(done)break
    total+=value.byteLength
    if(total>maxBytes){await reader.cancel();throw Error('工作区超出读取限制')}
    parts.push(value as BlobPart)
  }
  return JSON.parse(await new Blob(parts).text())
}
