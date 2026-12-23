import { useRef, useState } from 'react'
import { Icon } from './icons'
import { mapExtensions, mapExtension, mapOutputs, readMap, parseOutline, exportMap, type MapOutput } from './mindFormats'
import type { Topic } from './xmind'
import type { Paper } from './scene'
import { download } from './storage'
import './mapFiles.css'

type Preview = { title:string; roots:Topic[]; source?:Paper['source'] }
type Props = {
  title:string
  topics:Topic[]
  initial:'open'|'save'
  apply:(value:Preview,append:boolean)=>void
  complete:()=>void
}

function count(items:Topic[]):number {
  return items.reduce((n,t)=>n+1+count(t.children),0)
}

export function MapFiles({title,topics,initial,apply,complete}:Props) {
  const input=useRef<HTMLInputElement>(null)
  const [tab,setTab]=useState(initial)
  const [preview,setPreview]=useState<Preview>()
  const [text,setText]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [selected,setSelected]=useState(-1)
  const scope=selected>=0 && topics[selected] ? [topics[selected]] : topics

  async function load(file:File) {
    setBusy(true)
    setPreview(undefined)
    setError('')
    try {
      const kind=mapExtension(file.name)
      if(!kind) throw Error('请选择支持的导图文件')
      const roots=await readMap(file,kind)
      setPreview({title:file.name.replace(/\.[^.]+$/,'') || '导入的导图',roots,source:{kind,blob:file}})
      setText('')
    } catch(e) {setError(e instanceof SyntaxError?'文件内容不是有效的导图':(e as Error).message)}
    finally {setBusy(false)}
  }
  function paste() {
    setError('')
    try {
      const roots=parseOutline(text)
      setPreview({title:roots[0].title.slice(0,80)||'粘贴的大纲',roots})
    } catch(e) {setError((e as Error).message)}
  }
  function save(kind:MapOutput) {
    try {
      const name=selected<0 ? title : scope[0].title.slice(0,80) || title
      download(name+'.'+kind,exportMap(kind,scope,name))
      complete()
    } catch(e) {setError((e as Error).message)}
  }
  return <div className="map-files">
    <div className="map-tabs" role="group" aria-label="导图文件操作">
      <button aria-pressed={tab==='open'} onClick={()=>{setTab('open');setError('')}}>导入</button>
      <button aria-pressed={tab==='save'} disabled={!topics.length} onClick={()=>{setTab('save');setError('')}}>导出</button>
    </div>
    {tab==='open'? <>
      <input hidden type="file" aria-label="选择思维导图文件" ref={input} accept={mapExtensions.map(e=>'.'+e).join(',')}
        onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void load(file)}}/>
      <button className="map-choose" disabled={busy} onClick={()=>input.current?.click()}>
        <Icon name="upload" size={19}/>{busy?'正在读取…':'选择导图文件'}
      </button>
      <p>支持新版和旧版 XMind、FreeMind / Freeplane（.mm）、MindManager（.mmap）、OPML、思绪、百度脑图、Mind Elixir、Markdown 和缩进文本。</p>
      {!preview && <><label>粘贴大纲
        <textarea aria-label="粘贴大纲" maxLength={500000} rows={5} disabled={busy} value={text}
          placeholder={'# 项目计划\n- 准备阶段\n  - 收集资料\n- 交付阶段'} onChange={e=>setText(e.target.value)}/>
      </label>
      <button className="wide" disabled={!text.trim() || busy} onClick={paste}>预览大纲</button></>}
      {preview && <div className="map-preview">
        <div><strong>{preview.title}</strong><button aria-label="移除导入预览" onClick={()=>{setPreview(undefined);setError('')}}><Icon name="close" size={15}/></button></div>
        <span>{preview.roots.length} 张导图 · {count(preview.roots)} 个主题</span>
        <ul>{preview.roots.slice(0,4).map((r,i)=><li key={i}>{r.title || '未命名主题'}
          {!!r.children.length && <small>{r.children.slice(0,3).map(c=>c.title).join(' · ')}</small>}
        </li>)}</ul>
        <p>导入可编辑主题和层级。样式、关系线及附件可能简化。新建画布可同时保留导入原件。</p>
        <div className="map-destinations">
          {[true,false].map(append=><button key={String(append)} className={append?'':'primary'}
            onClick={()=>{try{apply(preview,append)}catch(e){setError((e as Error).message)}}}>
            {append?'插入当前画布':'在新画布打开'}
          </button>)}
        </div>
      </div>}
    </>:<>
      <label>导出范围
        <select value={selected} onChange={e=>setSelected(Number(e.target.value))}>
          <option value={-1}>全部导图（{topics.length}）</option>
          {topics.map((t,i)=><option key={i} value={i}>{i+1}. {t.title || '未命名主题'}</option>)}
        </select>
      </label>
      <div className="map-formats">{(Object.keys(mapOutputs) as MapOutput[]).map(ext=>
        <button type="button" key={ext} onClick={()=>save(ext)} aria-label={'导出 '+mapOutputs[ext]}>
          <Icon name={ext==='txt'||ext==='opml'||ext==='md'?'outline':'mind'} size={18}/>
          <span>{ext==='mm'?'FreeMind':mapOutputs[ext]}<small>.{ext}{ext==='mm'?' · Freeplane':''}</small></span>
        </button>)}</div>
      <p>共 {count(scope)} 个主题。XMind、OPML 可保存多张导图。单根格式会增加一个共同根主题。文本格式主要保留标题层级。</p>
      <p>保留完整样式、连线和画布内容，请使用「导出 → 可编辑画布」。</p>
    </>}
    {error && <p className="map-error" role="alert">{error}</p>}
  </div>
}
