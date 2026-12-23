import { useEffect, useRef, useState } from 'react'
import { Icon } from './icons'
import samples from './onlineSamples.json'
import './onlineLibrary.css'

const root='https://raw.githubusercontent.com/excalidraw/excalidraw-libraries/main/'
const site='https://libraries.excalidraw.com/'
type Entry = {
  name:string
  source:string
  preview:string
  authors:{name:string}[]
  description?:string
  itemNames?:string[]
  updated?:string
}
function path(value:unknown, extension:RegExp) {
  return typeof value==='string' && extension.test(value) &&
    value.split('/').every(part=>part && part!=='.' && part!=='..')
}
function valid(e:Entry){
  return e && typeof e.name==='string' && path(e.source,/\.excalidrawlib$/i) &&
    path(e.preview,/\.(png|jpe?g|webp|gif)$/i) && Array.isArray(e.authors) &&
    e.authors.every(a=>typeof a?.name==='string') &&
    (!e.itemNames || (Array.isArray(e.itemNames) && e.itemNames.every(s=>typeof s==='string'))) &&
    (!e.updated || typeof e.updated==='string') && (!e.description || typeof e.description==='string')
}
const url=(name:string)=>root+'libraries/'+name.split('/').map(encodeURIComponent).join('/')
const local=(e:Entry)=>samples.find(s=>s.source===e.source)
const options={credentials:'omit', referrerPolicy:'no-referrer',redirect:'error'} as const
let catalog:Entry[]|undefined
const aliases:Record<string,string>={
  '流程图':'flow','流程':'flow','架构':'architecture','便签':'sticky','图标':'icon','网络':'network',
  '数据库':'database','人物':'people','手绘':'hand','云':'cloud','线框':'wireframe','思维导图':'mind',
}

function Thumbnail({entry}:{entry:Entry}){
  const [failed,setFailed]=useState(false)
  const embedded=local(entry)?.thumbnail
  if(failed && !embedded)return <span className="online-empty">暂无预览</span>
  return <img alt={entry.name+' 预览'} loading="lazy" decoding="async" referrerPolicy="no-referrer"
    crossOrigin="anonymous" src={embedded || url(entry.preview)} onError={()=>setFailed(true)}/>
}

export function OnlineLibrary({ready,importFile}:{ready:boolean;importFile:(file:File)=>Promise<void>}){
  const [entries,setEntries]=useState<Entry[]>(()=>catalog??samples.map(s=>s.entry))
  const [query,setQuery]=useState('')
  const [refresh,setRefresh]=useState(0)
  const [loading,setLoading]=useState(!catalog)
  const [offline,setOffline]=useState(false)
  const [downloading,setDownloading]=useState('')
  const [failed,setFailed]=useState('')
  const [page,setPage]=useState(0)
  const download=useRef<AbortController|null>(null)
  useEffect(()=>()=>download.current?.abort(),[])
  useEffect(()=>{
    if(catalog && !refresh)return
    let alive=true
    const controller=new AbortController()
    const timer=setTimeout(()=>controller.abort(),12000)
    async function load(){
      setLoading(true)
      setOffline(false)
      try{
        const r=await fetch(root+'libraries.json',{...options,signal:controller.signal,cache:'no-cache'})
        if(!r.ok)throw Error()
        const data=await r.json()
        const list:Entry[]=Array.isArray(data)?data.filter(valid):[]
        if(!list.length)throw Error()
        if(!alive)return
        catalog=list.sort((a,b)=>(b.updated||'').localeCompare(a.updated||''))
        setEntries(catalog)
        setPage(0)
      }catch{
        if(alive)setOffline(true)
      }finally{
        clearTimeout(timer)
        if(alive)setLoading(false)
      }
    }
    void load()
    return ()=>{ alive=false;controller.abort();clearTimeout(timer) }
  },[refresh])

  async function add(entry:Entry){
    if(!ready || download.current)return
    const controller=new AbortController()
    download.current=controller
    setDownloading(entry.source)
    setFailed('')
    const timer=setTimeout(()=>controller.abort(),20000)
    try{
      const fallback=local(entry)
      let data:BlobPart
      if(fallback && !catalog)data=fallback.content
      else {
        try{
          const r=await fetch(url(entry.source),{...options,signal:controller.signal})
          if(!r.ok || Number(r.headers.get('Content-Length'))>32*1024*1024)throw Error()
          data=await r.blob()
        }catch(error){
          if(!fallback || controller.signal.aborted)throw error
          data=fallback.content
        }
      }
      if(!controller.signal.aborted)await importFile(new File([data],entry.name+'.excalidrawlib'))
    }catch{
      setFailed(entry.source)
    }finally{
      clearTimeout(timer)
      download.current=null
      setDownloading('')
    }
  }
  const terms=query.trim().toLowerCase().split(/\s+/).map(t=>aliases[t]||t)
  const list=entries.filter(e=>{
    const content=[e.name,e.description,...e.authors.map(a=>a.name),...(e.itemNames||[])].join(' ').toLowerCase()
    return terms.every(t=>content.includes(t))
  })
  const size=8
  const pages=Math.ceil(list.length/size)
  return <section className="online-library">
    <div className="online-heading">
      <a href={site} target="_blank" rel="noreferrer">Excalidraw 社区 ↗</a>
      <span>{list.length} 个库</span>
      <button disabled={loading || !!downloading} onClick={()=>setRefresh(n=>n+1)}>刷新</button>
    </div>
    <label className="asset-filter">
      <Icon name="search" size={16}/>
      <input type="search" aria-label="搜索在线素材" placeholder="搜索名称、作者或关键词"
        value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}}/>
    </label>
    {loading && <p role="status">正在获取官方目录…</p>}
    {offline && <p role="status">{catalog?'暂时无法更新，显示本次会话中的目录。':'未能连接目录，仍可导入以下离线示例。'}</p>}
    {!list.length && !loading && <p>未找到匹配的素材库，可尝试英文关键词。</p>}
    {pages>1 && <div className="online-pages">
      <button disabled={!page} onClick={()=>setPage(page-1)}>上一页</button>
      <span>{page+1} / {pages}</span>
      <button disabled={page+1>=pages} onClick={()=>setPage(page+1)}>下一页</button>
    </div>}
    <div className="online-grid">{list.slice(page*size,(page+1)*size).map(e=>
      <article key={e.source}>
        <a target="_blank" rel="noreferrer" title={e.description} href={url(e.preview)}>
          <Thumbnail entry={e}/>
          <strong>{e.name}</strong>
        </a>
        <small>{e.authors.map(a=>a.name).join(', ') || 'Excalidraw'}</small>
        {failed===e.source && <small role="alert">下载失败，请重试。</small>}
        <button disabled={!ready || !!downloading} onClick={()=>void add(e)} aria-label={'导入 '+e.name}>
          {downloading===e.source?'正在导入…':'加入收藏'}
        </button>
      </article>)}</div>
    <p>素材来自 Excalidraw 社区，按 <a href="https://github.com/excalidraw/excalidraw-libraries/blob/main/LICENSE" target="_blank" rel="noreferrer">MIT 许可</a>发布。导入时将跳过不支持的内容。</p>
  </section>
}
