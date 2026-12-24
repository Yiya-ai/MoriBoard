import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent, type ReactNode } from 'react'
import { preferences } from './profile'
import { customizeToolbar } from './ToolbarMode'
import './toolbarEditor.css'

type Tool = { id:string; label:string; icon:ReactNode }
const changed='mori-toolbar-layout'
function subscribe(refresh:()=>void){
  window.addEventListener(changed,refresh)
  window.addEventListener('storage',refresh)
  return ()=>{
    window.removeEventListener(changed,refresh)
    window.removeEventListener('storage',refresh)
  }
}

function decode<T extends Tool>(raw:string|null,tools:T[]){
  if(!raw)return null
  try{
    const ids:unknown=JSON.parse(raw)
    if(!Array.isArray(ids))return null
    const items=[...new Set(ids)].map(id=>tools.find(t=>t.id===id)).filter((t):t is T=>!!t)
    return items.length?items:null
  }catch{return null}
}

export function useToolbarLayout<T extends Tool>(simple:boolean,tools:T[]){
  const key=simple?'mori-toolbar-layout-simple-v1':'mori-toolbar-layout-full-v1'
  const raw=useSyncExternalStore(subscribe,()=>preferences.getItem(key))
  const [editing,setEditing]=useState(false)
  useEffect(()=>{
    const open=()=>setEditing(true)
    window.addEventListener(customizeToolbar,open)
    return ()=>window.removeEventListener(customizeToolbar,open)
  },[])
  useEffect(()=>setEditing(false),[simple])
  return {custom:decode(raw,tools),editing,close:()=>setEditing(false),save:(items:Tool[]|null)=>{
    if(items)preferences.setItem(key,JSON.stringify(items.map(t=>t.id)))
    else preferences.removeItem(key)
    window.dispatchEvent(new Event(changed))
    setEditing(false)
  }}
}

function move(items:Tool[],from:number,to:number){
  if(from===to||from<0||to<0||to>=items.length)return items
  const next=[...items]
  next.splice(to,0,...next.splice(from,1))
  return next
}

type Drag={pointer:number;tool:Tool;x:number;y:number;timer:number;active:boolean;to:number}
export function ToolbarEditor({simple,tools,defaults,custom,save,close}:{
  simple:boolean;tools:Tool[];defaults:Tool[];custom:Tool[]|null;save:(items:Tool[]|null)=>void;close:()=>void
}){
  const dialog=useRef<HTMLDialogElement>(null)
  const drag=useRef<Drag|null>(null)
  const [ghost,setGhost]=useState<Drag|null>(null)
  const [draft,setDraft]=useState(custom)
  const items=draft??defaults
  const [selected,setSelected]=useState(items[0].id)
  const index=Math.max(0,items.findIndex(t=>t.id===selected))
  const hidden=tools.filter(t=>!items.some(item=>item.id===t.id))
  function cancel(){
    clearTimeout(drag.current?.timer)
    drag.current=null
    setGhost(null)
  }
  useEffect(()=>{
    const el=dialog.current!
    el.showModal()
    window.addEventListener('blur',cancel)
    return ()=>{
      window.removeEventListener('blur',cancel)
      clearTimeout(drag.current?.timer)
      el.close()
    }
  },[])
  function start(e:PointerEvent<HTMLButtonElement>,tool:Tool,i:number){
    if(e.button!==0||!e.isPrimary||drag.current)return
    const d={pointer:e.pointerId,tool,x:e.clientX,y:e.clientY,timer:0,active:false,to:i}
    drag.current=d
    setSelected(tool.id)
    // Capture on the stationary grid, so dropping across rows can't click a hide control.
    e.currentTarget.closest('.layout-grid')!.setPointerCapture(e.pointerId)
    d.timer=window.setTimeout(()=>{
      d.active=true
      setGhost({...d})
    },e.pointerType==='mouse'?100:330)
  }
  function track(e:PointerEvent<HTMLDivElement>){
    const d=drag.current
    if(!d||d.pointer!==e.pointerId)return
    if(!d.active){
      if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<8)return
      if(e.pointerType!=='mouse')return cancel()
      clearTimeout(d.timer)
      d.active=true
    }
    d.x=e.clientX
    d.y=e.clientY
    let best=Infinity
    Array.from(e.currentTarget.children).forEach((slot,i)=>{
      const r=slot.getBoundingClientRect()
      const dist=Math.hypot(d.x-r.x-r.width/2,d.y-r.y-r.height/2)
      if(dist<best){d.to=i;best=dist}
    })
    setGhost({...d})
  }
  function finish(e:PointerEvent<HTMLDivElement>){
    const d=drag.current
    if(!d||e.pointerId!==d.pointer)return
    if(d.active){
      track(e)
      const r=e.currentTarget.getBoundingClientRect()
      if(d.x>=r.left-12&&d.x<=r.right+12&&d.y>=r.top-12&&d.y<=r.bottom+12){
        const next=move(items,items.findIndex(t=>t.id===d.tool.id),d.to)
        if(next!==items)setDraft(next)
      }
    }
    cancel()
  }
  const reorder=(from:number,to:number)=>{
    setSelected(items[from].id)
    const next=move(items,from,to)
    if(next!==items)setDraft(next)
  }
  const preview=ghost?move(items,items.findIndex(t=>t.id===ghost.tool.id),ghost.to):items
  return <dialog className="layout-editor plait-board-attached" ref={dialog} aria-label="自定义工具栏"
    onCancel={e=>{e.preventDefault();close()}} onPointerDown={e=>e.stopPropagation()}
    onKeyDown={e=>e.stopPropagation()} onContextMenu={e=>e.preventDefault()}>
    <header><h2>自定义工具栏</h2><span>{simple?'精简':'完整'}模式</span>
      <button type="button" onClick={close}>取消</button>
      <button type="button" className="layout-save" onClick={()=>save(draft)}>完成</button>
    </header>
    <section>
      <p>长按拖动调整顺序，点减号隐藏工具。</p>
      <div className="layout-grid" aria-label="已显示的工具" role="group" onPointerMove={track}
        onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel}>
        {preview.map((tool,i)=><div key={tool.id} className={ghost?.tool.id===tool.id?'layout-slot dropping':'layout-slot'}>
          <button type="button" aria-label={'排序'+tool.label} aria-pressed={tool.id===items[index].id}
            onPointerDown={e=>start(e,tool,i)} onClick={()=>setSelected(tool.id)}
            onKeyDown={e=>{
              if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
                e.preventDefault()
                reorder(i,i+(e.key==='ArrowLeft'?-1:1))
              }
            }}>{tool.icon}{tool.label}</button>
          <button type="button" className="layout-minus" disabled={items.length===1}
            aria-label={'隐藏'+tool.label} onClick={()=>setDraft(items.filter(t=>t.id!==tool.id))}>−</button>
        </div>)}
      </div>
      <div className="layout-position">
        <span aria-live="polite">{items[index].label} · {index+1} / {items.length}</span>
        <button type="button" disabled={!index} onClick={()=>reorder(index,index-1)}>前移</button>
        <button type="button" disabled={index===items.length-1} onClick={()=>reorder(index,index+1)}>后移</button>
      </div>
      <h3>已隐藏</h3>
      {hidden.length===0?<p>所有工具都已显示</p>:<div className="layout-grid">
        {hidden.map(tool=><button type="button" key={tool.id} aria-label={'显示'+tool.label}
          onClick={()=>{setDraft([...items,tool]);setSelected(tool.id)}}>
          {tool.icon}{tool.label}<span>+</span>
        </button>)}
      </div>}
    </section>
    <footer>
      <button type="button" onClick={()=>{setDraft(null);setSelected(defaults[0].id)}}>恢复默认</button>
      <span>登录后自动同步到其他设备</span>
    </footer>
    {ghost&&<div className="layout-ghost" aria-hidden style={{left:ghost.x,top:ghost.y}}>{ghost.tool.icon}</div>}
  </dialog>
}
