import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BoardTransforms, clearSelectedElement, getViewportOrigination, PlaitBoard, PlaitPointerType,
  Transforms, type PlaitElement } from '@plait/core'
import { BasicShapes, createGeometryElement } from '@plait/draw'
import { Icon } from './icons'
import {center,clipPolygon,rotate} from './frameGeometry'
import { embedSource, normalizeEmbedUrl } from './embedUrl'
import './embed.css'

type Request={mode:'create'}|{mode:'edit'|'view';id:string;url:string}
type Props={board:PlaitBoard}
const dialogs=new WeakMap<PlaitBoard,(request:Request)=>void>()
function request(board:PlaitBoard, detail:Request){
  dialogs.get(board)?.(detail)
}
export function openEmbed(board:PlaitBoard){
  if(!PlaitBoard.isReadonly(board))request(board,{mode:'create'})
}

export function embedCard(url:string):PlaitElement{
  const link=new URL(url)
  const path=link.pathname==='/'?'':link.pathname
  const caption=link.host+(path.length>38?path.slice(0,37)+'…':path)
  const card=createGeometryElement(BasicShapes.roundRectangle,[[-240,-135],[240,135]],
    '网页  ·  '+caption,{strokeColor:'#a39fe9',fill:'#f2f1ff',strokeWidth:1},
    {'font-size':'17',color:'#494494'})
  return {...card,moriEmbed:{url},moriInk:'clean',moriCorner:'round'}
}

export function EmbedActions({board,element}:Props & {element:PlaitElement}){
  const url=normalizeEmbedUrl(element.moriEmbed?.url)
  if(!url)return null
  function show(mode:'edit'|'view'){
    if(url)request(board,{mode,id:element.id,url})
  }
  return <fieldset className="embed-actions">
    <legend>网页</legend>
    <div title={url}>{new URL(url).host}</div>
    <div className="buttonList">
      <button className="ex-option" type="button" aria-label="加载网页" title="加载网页" onClick={()=>show('view')}><Icon name="eye"/></button>
      {!element.locked && !PlaitBoard.isReadonly(board) && <button className="ex-option" type="button" title="编辑网址" aria-label="编辑网址" onClick={()=>show('edit')}><Icon name="pen"/></button>}
      <a className="ex-option" href={url} target="_blank" rel="noreferrer noopener" title="在新标签页打开" aria-label="在新标签页打开"><Icon name="export"/></a>
    </div>
  </fieldset>
}

function UrlDialog({board,action,close}:Props & {action:Request;close:()=>void}){
  const [value,setValue]=useState(action.mode==='create'?'':action.url)
  const [error,setError]=useState('')
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const node=dialog.current!
    node.showModal()
    node.querySelector('input')?.select()
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape' && !e.isComposing){e.preventDefault();node.close()}
      e.stopPropagation()
    }
    window.addEventListener('keydown',key,true)
    window.addEventListener('keyup',key,true)
    return ()=>{
      window.removeEventListener('keydown',key,true)
      window.removeEventListener('keyup',key,true)
      node.close()
    }
  },[])
  function save(){
    const url=normalizeEmbedUrl(value)
    if(!url)return setError('请输入完整的 https:// 或 http:// 网页地址，不能包含账号或密码。')
    if(PlaitBoard.isReadonly(board))return setError('当前画布为只读。')
    const card=embedCard(url)
    if(action.mode==='create'){
      const [x,y]=getViewportOrigination(board)??[0,0]
      const zoom=board.viewport.zoom
      const host=PlaitBoard.getBoardContainer(board)
      const cx=x+host.clientWidth/2/zoom, cy=y+host.clientHeight/2/zoom
      const w=Math.min(480,(host.clientWidth-56)/zoom),h=w*9/16
      card.points=[[cx-w/2,cy-h/2],[cx+w/2,cy+h/2]]
      BoardTransforms.updatePointerType(board,PlaitPointerType.selection)
      Transforms.insertNode(board,card,[board.children.length])
      clearSelectedElement(board)
      Transforms.addSelectionWithTemporaryElements(board,[card])
    }else{
      const index=board.children.findIndex(e=>e.id===action.id)
      const target=board.children[index]
      if(!target || target.locked || normalizeEmbedUrl(target.moriEmbed?.url)!==action.url)
        return setError('该网页已变更，或已被锁定。请重新选择。')
      Transforms.setNode(board,{moriEmbed:{url},text:card.text},[index])
    }
    close()
  }
  return <dialog className="embed-dialog plait-board-attached" ref={dialog} aria-modal="true" aria-label={action.mode==='create'?'嵌入网页':'编辑网址'}
    onClose={close} onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
    <form onSubmit={e=>{e.preventDefault();save()}}>
      <h3><Icon name="link"/>{action.mode==='create'?'嵌入网页':'编辑网址'}</h3>
      <input autoFocus inputMode="url" aria-label="网页地址" placeholder="https://…" maxLength={4096} value={value}
        onChange={e=>{setError('');setValue(e.target.value)}}/>
      {error && <span role="alert">{error}</span>}
      <p>选中网页卡片，点击「加载网页」后才会连接外部网站。部分网站只允许在新标签页打开。</p>
      <footer><button type="button" onClick={close}>取消</button>
        <button type="submit">{action.mode==='create'?'插入网页':'保存网址'}</button></footer>
    </form>
  </dialog>
}

// Keep an active document independent of scene serialization. No imported
// URL is fetched on load. Close the viewer if its target is edited or removed.
function Viewer({board,action,close}:Props & {action:Exclude<Request,{mode:'create'}>;close:()=>void}){
  const surface=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const host=PlaitBoard.getBoardContainer(board)
    const node=surface.current!
    let frame=0
    function position(){
      const item=board.children.find(e=>e.id===action.id)
      if(!item?.points || item.points.length!==2 || normalizeEmbedUrl(item.moriEmbed?.url)!==action.url)return close()
      const [[x,y],[u,v]]=item.points
      const [ox,oy]=getViewportOrigination(board)??[0,0]
      const zoom=board.viewport.zoom
      const box=host.getBoundingClientRect()
      const w=Math.abs(u-x),h=Math.abs(v-y)
      const px=box.left+(Math.min(x,u)-ox)*zoom
      const py=box.top+(Math.min(y,v)-oy)*zoom
      const clip=clipPolygon(board.children,item)
      node.style.clipPath=clip ? clip.length?'polygon('+clip.map(p=>{
        const [a,b]=rotate(p,center(item),-(item.angle??0))
        return (a-Math.min(x,u))+'px '+(b-Math.min(y,v))+'px'
      }).join(',')+')':'inset(100%)':''
      node.style.width=w+'px'
      node.style.height=h+'px'
      node.style.transform='translate('+px+'px,'+py+'px) scale('+zoom+') translate(50%,50%) rotate('+(item.angle??0)+'rad) translate(-50%,-50%)'
    }
    function schedule(){
      cancelAnimationFrame(frame)
      frame=requestAnimationFrame(position)
    }
    const observer=new MutationObserver(schedule)
    observer.observe(host,{attributes:true,childList:true,subtree:true})
    const resize=new ResizeObserver(schedule)
    resize.observe(host)
    host.addEventListener('scroll',schedule,true)
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape')close()}
    const outside=(e:PointerEvent)=>{
      if(!(e.target as Element)?.closest('.embed-live,.embed-view-tools,.zoom-toolbar,.overview'))close()
    }
    document.addEventListener('pointerdown',outside,true)
    window.addEventListener('keydown',key,true)
    position()
    return ()=>{
      observer.disconnect()
      resize.disconnect()
      cancelAnimationFrame(frame)
      host.removeEventListener('scroll',schedule,true)
      window.removeEventListener('keydown',key,true)
      document.removeEventListener('pointerdown',outside,true)
    }
  },[board,action,close])
  const src=embedSource(action.url)
  return <>
    <div className="embed-live plait-board-attached" ref={surface}>
      <iframe title="嵌入网页内容" src={src} sandbox="allow-scripts" referrerPolicy="no-referrer"
        allow="camera 'none'; microphone 'none'; geolocation 'none'; fullscreen 'none'"/>
    </div>
    <div className="embed-view-tools plait-board-attached">
      <span title={action.url}>{new URL(action.url).host}</span>
      <a href={action.url} target="_blank" rel="noreferrer noopener">在新标签页打开</a>
      <button type="button" aria-label="关闭网页" title="关闭网页" onClick={close}><Icon name="close"/></button>
    </div>
  </>
}

export function Embeds({board}:Props){
  const [action,setAction]=useState<Request|null>(null)
  useEffect(()=>{
    dialogs.set(board,setAction)
    return ()=>{dialogs.delete(board)}
  },[board])
  if(!action)return null
  const close=()=>setAction(null)
  return createPortal(action.mode==='view'?<Viewer board={board} action={action} close={close}/>:
    <UrlDialog board={board} action={action} close={close}/>,document.body)
}
