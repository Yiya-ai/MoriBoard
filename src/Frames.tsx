// Frame containment adapted from Excalidraw 9743fa54, element/src/frame.ts (MIT).
// A frame is a native Plait geometry. Child coordinates stay in world space.
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import {
  BoardTransforms, clearSelectedElement, getRectangleByElements, getSelectedElements,
  getViewportOrigination, PlaitBoard, PlaitHistoryBoard, PlaitPointerType, RectangleClient,
  Transforms, type PlaitElement, type Point,
} from '@plait/core'
import { BasicShapes, createGeometryElement } from '@plait/draw'
import { ancestors,center,clipPolygon,corners,descendants,inFrame,intersect,rotate,visibleAt } from './frameGeometry'
import { isLocked,withFrameTransform } from './objectLocks'
import {useToolIndicator} from './toolIndicator'
import {attachTabletLayer} from '../packages/react-board/src/hooks/use-tablet-input'
import './frames.css'

type Rect = RectangleClient
type Frame = PlaitElement & {moriFrame:{name:string;clip:boolean};points:Point[]}
const isFrame=(e:PlaitElement|undefined):e is Frame=>!!e?.moriFrame && e.shape==='rectangle' && e.points?.length===2
const bounds=(element:PlaitElement)=>RectangleClient.getRectangleByPoints(element.points!)
function outline(e:PlaitElement):Point[]{
  if(e.points?.length===2 && (e.type==='geometry'||e.type==='image'))return corners(e)
  return e.points??[]
}
function contained(frame:PlaitElement,e:PlaitElement){
  const p=outline(e)
  return p.length>0 && p.every(pt=>inFrame(frame,pt))
}
function overlaps(frame:PlaitElement,e:PlaitElement){
  if(e.type==='geometry'||e.type==='image')return intersect(corners(e),corners(frame)).length>0
  const b=bounds(e)
  return intersect([[b.x,b.y],[b.x+b.width,b.y],[b.x+b.width,b.y+b.height],[b.x,b.y+b.height]],corners(frame)).length>0
}
const area=(e:PlaitElement)=>{const b=bounds(e);return b.width*b.height}
function target(board:PlaitBoard,element:PlaitElement,creating=false) {
  const frames=board.children.filter(isFrame)
  if(!frames.length)return
  const b=bounds(element)
  const pivot:Point=[b.x+b.width/2,b.y+b.height/2]
  const previous=frames.find(e=>e.id===element.moriFrameId)
  const current=previous && overlaps(previous,element)?previous:undefined
  const possible=frames.filter(f=>{
    if(f.id===element.id || isLocked(board,f))return false
    if(isFrame(element) && (area(f)<=area(element) || ancestors(board.children,f).some(a=>a.id===element.id)))return false
    if(!inFrame(f,pivot)||!visibleAt(board,f,pivot))return false
    if(creating && !contained(f,element))return false
    if(current && current.id!==f.id && !ancestors(board.children,f).some(a=>a.id===current.id))return false
    return true
  })
  // Keep a partially clipped member until it has completely left its frame.
  possible.sort((a,b)=>area(a)-area(b))
  return possible[0]?.id ?? current?.id
}
function select(board:PlaitBoard,items:PlaitElement[]){
  clearSelectedElement(board)
  Transforms.addSelectionWithTemporaryElements(board,items)
}
const listeners=new WeakMap<PlaitBoard,()=>void>()
const drawing=new WeakSet<PlaitBoard>()
export function startFrame(board:PlaitBoard){
  if(PlaitBoard.isReadonly(board))return
  BoardTransforms.updatePointerType(board,PlaitPointerType.selection)
  clearSelectedElement(board)
  Transforms.setSelection(board,null)
  drawing.add(board)
  listeners.get(board)?.()
}
const eligible=(element:PlaitElement)=>!element.locked&&!!element.points?.length
function candidates(board:PlaitBoard) {
  const items=getSelectedElements(board).filter(e=>eligible(e)&&board.children.includes(e)&&!isLocked(board,e))
  return items.filter(e=>!ancestors(board.children,e).some(frame=>items.includes(frame)))
}
export function canWrapSelection(board:PlaitBoard){
  return !PlaitBoard.isReadonly(board)&&candidates(board).length>0
}
function create(board:PlaitBoard,b:Rect,selected?:PlaitElement[]) {
  const frame=createGeometryElement(BasicShapes.rectangle,[[b.x,b.y],[b.x+b.width,b.y+b.height]],'',{
    fill:'#00000000',strokeColor:'#9698ac',strokeWidth:1,
  })
  const used=new Set(board.children.filter(isFrame).map(f=>f.moriFrame.name))
  let n=1
  while(used.has('画框 '+n))n++
  Object.assign(frame,{moriFrame:{name:'画框 '+n,clip:true},moriInk:'clean',moriCorner:'square',moriFill:'solid'})
  const owner=target(board,frame,true)
  if(owner)Object.assign(frame,{moriFrameId:owner})
  const members=selected??board.children.filter(el=>eligible(el)&&!isLocked(board,el)&&
    (el.moriFrameId??null)===(owner??null)&&contained(frame,el))
  PlaitHistoryBoard.withNewBatch(board,()=>{
    // Insert behind its contents so they remain individually editable.
    for(const member of members)Transforms.setNode(board,{moriFrameId:frame.id},[board.children.indexOf(member)])
    Transforms.insertNode(board,frame,[0])
    select(board,[frame])
  })
}
export function wrapSelection(board:PlaitBoard){
  const members=candidates(board)
  if(!members.length||PlaitBoard.isReadonly(board))return false
  const b=getRectangleByElements(board,members,true)
  create(board,{x:b.x-24,y:b.y-24,width:b.width+48,height:b.height+48},members)
  return true
}
function moveMembers(board:PlaitBoard,frame:Frame,prev:Rect,next:Rect,angle:number){
  const selected=new Set(getSelectedElements(board).map(e=>e.id))
  const oldPivot=RectangleClient.getCenterPoint(prev)
  const dx=next.x-prev.x,dy=next.y-prev.y
  const shift=(p:Point):Point=>{
    const [x,y]=rotate(p,oldPivot,angle)
    return [x+dx,y+dy]
  }
  const indices=new Map(board.children.map((e,i)=>[e.id,i]))
  // Transform descendants once in world space, even when an intermediate
  // frame is locked. A selected child is already transformed by Plait.
  const tree=descendants(board,frame.id)
  const selectedFrames=new Set(tree.filter(e=>e.moriFrame && selected.has(e.id)).map(e=>e.id))
  withFrameTransform(board,()=>{
    for(const item of tree){
      const index=indices.get(item.id)!
      if(!item.points?.length || selected.has(frame.id) && (selected.has(item.id) ||
        selectedFrames.size && ancestors(board.children,item).some(p=>selectedFrames.has(p.id))))continue
      if(angle && (item.type==='geometry'||item.type==='image')){
        const [x,y]=center(item)
        const [u,v]=shift([x,y])
        const points=item.points.map(([px,py]):Point=>[px+u-x,py+v-y])
        const nextAngle=((item.angle||0)+angle+2*Math.PI)%(2*Math.PI)
        Transforms.setNode(board,{points,angle:nextAngle},[index])
      }else{
        Transforms.setNode(board,{points:item.points.map(shift)},[index])
      }
    }
  })
}
export function installFrames(board:PlaitBoard){
  const {apply,isHit,isInsidePoint,keyDown}=board
  board.keyDown=event=>{
    // A frame's caption belongs to the container. Do not let a printable
    // shortcut create a second text editor inside its transparent rectangle.
    if(!event.ctrlKey&&!event.metaKey&&!event.altKey && (event.key.length===1||event.key==='Enter') &&
        getSelectedElements(board).some(isFrame)){
      if(event.key==='Enter'){
        document.querySelector<HTMLInputElement>('.frame-actions input')?.select()
        event.preventDefault()
      }
      if(event.key!==' ')return
    }
    keyDown(event)
  }
  let syncing=false
  board.isHit=(element,point,strict)=>visibleAt(board,element,point)&&isHit(element,point,strict)
  board.isInsidePoint=(element,point)=>visibleAt(board,element,point)&&isInsidePoint(element,point)
  board.apply=op=>{
    if(syncing||PlaitHistoryBoard.isSaving(board)===false||!('path' in op)||op.path.length!==1)return apply(op)
    const index=op.path[0]
    const before=board.children[index]
    if(op.type==='insert_node'){
      const item=op.node as PlaitElement
      if(eligible(item)&&!item.moriFrame&&!item.moriFrameId){
        const owner=target(board,item)
        if(owner)item.moriFrameId=owner
      }
      return apply(op)
    }
    if(op.type==='remove_node'&&isFrame(before)){
      apply(op)
      board.children.forEach((e,i)=>{
        if(e.moriFrameId===before.id)Transforms.setNode(board,{moriFrameId:before.moriFrameId??null},[i])
      })
      return
    }
    if(op.type!=='set_node'||!before||!before.points?.length ||
        !('points' in op.newProperties||'angle' in op.newProperties))return apply(op)
    const changes=op.newProperties as Partial<PlaitElement>
    const points=changes.points??before.points
    if(!points?.length)return apply(op)
    if(changes.points && eligible(before)&&!('moriFrameId' in changes)){
      const owner=target(board,{...before,...changes,points})
      if(owner!==before.moriFrameId){
        if(before.moriFrameId)Object.assign(op.properties,{moriFrameId:before.moriFrameId})
        if(owner)Object.assign(op.newProperties,{moriFrameId:owner})
      }
    }
    if(!isFrame(before))return apply(op)
    const prev=bounds(before)
    apply(op)
    const after=board.children[index]
    if(!isFrame(after))return
    const next=bounds(after)
    const angle=(after.angle||0)-(before.angle||0)
    syncing=true
    try{
      if(Math.abs(next.width-prev.width)<.001&&Math.abs(next.height-prev.height)<.001){
        if(angle||next.x!==prev.x||next.y!==prev.y)moveMembers(board,after,prev,next,angle)
      }else{
        const parents=ancestors(board.children,after)
        board.children.forEach((e,i)=>{
          if(!eligible(e)||e.id===after.id||parents.some(p=>p.id===e.id))return
          if(e.moriFrameId===after.id&&!overlaps(after,e))Transforms.setNode(board,{moriFrameId:after.moriFrameId??null},[i])
          else if((e.moriFrameId??null)===(after.moriFrameId??null)&&contained(after,e))Transforms.setNode(board,{moriFrameId:after.id},[i])
        })
      }
    }finally{syncing=false}
  }
}

export function FrameActions({board,element:selection}:{board:PlaitBoard;element:PlaitElement}){
  // Undo/redo can replace nodes before Plait refreshes its selected references.
  const element=board.children.find(item=>item.id===selection.id)??selection
  const [name,setName]=useState(element.moriFrame.name)
  useEffect(()=>setName(element.moriFrame.name),[element.moriFrame.name])
  const members=board.children.filter(e=>e.moriFrameId===element.id)
  const angle=Math.round((element.angle??0)*180/Math.PI*10)/10
  const [degrees,setDegrees]=useState(String(angle))
  useLayoutEffect(()=>setDegrees(String(angle)),[angle,element.id])
  const descendantsIds=new Set(descendants(board,element.id).map(e=>e.id))
  const parents=board.children.filter(e=>isFrame(e) && e.id!==element.id && !descendantsIds.has(e.id) && !isLocked(board,e))
  function update(properties:Partial<PlaitElement>){
    const i=board.children.findIndex(e=>e.id===element.id)
    if(i<0||isLocked(board,board.children[i]))return
    PlaitHistoryBoard.withNewBatch(board,()=>Transforms.setNode(board,properties,[i]))
  }
  function turn(value:number){
    if(!Number.isFinite(value)){setDegrees(String(angle));return}
    const next=((value%360)+360)%360
    setDegrees(String(Math.round(next*10)/10))
    if(next!==angle)update({angle:next*Math.PI/180})
  }
  function patch(changes:Partial<Frame['moriFrame']>){
    const i=board.children.findIndex(e=>e.id===element.id)
    if(i>=0&&!board.children[i].locked)Transforms.setNode(board,{moriFrame:{...board.children[i].moriFrame,...changes}},[i])
  }
  return <fieldset className="frame-actions" disabled={element.locked}>
    <legend>容器画框</legend>
    <input aria-label="画框名称" value={name} maxLength={80} onChange={e=>setName(e.target.value)}
      onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing)e.currentTarget.blur()}}
      onBlur={()=>{const value=name.trim()||element.moriFrame.name;setName(value);if(value!==element.moriFrame.name)patch({name:value})}}/>
    <div className="frame-rotation">
      <button type="button" aria-label="画框逆时针旋转 90 度" title="逆时针旋转 90°" onClick={()=>turn(angle-90)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7"><path d="M3 4v6h6M3.5 10a9 9 0 1 1 .7 6"/></svg>
      </button>
      <label title="旋转角度，回车确认">
        <input aria-label="画框旋转角度" inputMode="decimal" value={degrees}
          onChange={e=>setDegrees(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();e.stopPropagation();e.currentTarget.blur()}
            if(e.key==='Escape'){setDegrees(String(angle));e.stopPropagation()}
            if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();turn(angle+(e.key==='ArrowUp'?1:-1)*(e.shiftKey?15:1))}}}
          onBlur={e=>{const value=e.currentTarget.value.trim();turn(value?Number(value):angle)}}/>°
      </label>
      <button type="button" aria-label="画框顺时针旋转 90 度" title="顺时针旋转 90°" onClick={()=>turn(angle+90)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7"><path d="M21 4v6h-6m5.5 0a9 9 0 1 0-.7 6"/></svg>
      </button>
    </div>
    {!!(parents.length||element.moriFrameId) && <label className="frame-parent">上级
      <select aria-label="父画框" value={element.moriFrameId||''} onChange={e=>{
        const parent=parents.find(p=>p.id===e.target.value)
        if(parent&&!overlaps(parent,element)){
          const [x,y]=center(element),[a,b]=center(parent)
          update({moriFrameId:parent.id,points:element.points!.map(([u,v]):Point=>[u+a-x,v+b-y])})
        }else update({moriFrameId:parent?.id??null})
      }}>
        <option value="">顶层画布</option>
        {parents.map(item=><option key={item.id} value={item.id}>{item.moriFrame.name}</option>)}
      </select>
    </label>}
    <label><input type="checkbox" checked={element.moriFrame.clip} onChange={e=>patch({clip:e.target.checked})}/>裁剪超出部分</label>
    <button type="button" disabled={!members.length} onClick={()=>select(board,members)}>选择框内对象 ({members.length})</button>
    <button type="button" title="保留框内所有对象" onClick={()=>{
      const index=board.children.findIndex(e=>e.id===element.id)
      if(index<0)return
      PlaitHistoryBoard.withNewBatch(board,()=>{
        clearSelectedElement(board)
        const point=board.children[index].points![0]
        Transforms.setSelection(board,{anchor:point,focus:point})
        Transforms.removeNode(board,[index])
      })
    }}>移除画框</button>
  </fieldset>
}

function applyClips(board:PlaitBoard){
  const host=PlaitBoard.getElementHost(board)
  if(!host)return
  const elements=new Map(board.children.map(e=>[e.id,e]))
  for(const group of Array.from(host.children)){
    const item=elements.get(group.getAttribute('plait-data-id')||'')
    const chain=item?ancestors(board.children,item,elements):[]
    const frame=chain.find(f=>f.moriFrame.clip)
    if(!frame||!item){
      if(group.hasAttribute('data-frame-clip')){
        group.removeAttribute('clip-path')
        group.removeAttribute('data-frame-clip')
        group.querySelector(':scope > clipPath[data-mori]')?.remove()
      }
      continue
    }
    const polygon=clipPolygon(board.children,item,chain)??[]
    const ns='http://www.w3.org/2000/svg'
    let clip=group.querySelector(':scope > clipPath[data-mori]')
    if(!clip){
      clip=document.createElementNS(ns,'clipPath')
      clip.setAttribute('data-mori','')
      clip.id='frame-'+Math.random().toString(36).slice(2)
      clip.append(document.createElementNS(ns,'polygon'))
      group.append(clip)
    }
    // The clip is attached to the outer SVG group. Some Plait renderers
    // rotate that group, others rotate its contents, so use its actual matrix.
    const transforms=(group as SVGGraphicsElement).transform.baseVal
    let matrix=new DOMMatrix()
    for(let i=0;i<transforms.numberOfItems;i++)matrix=matrix.multiply(transforms.getItem(i).matrix)
    const local=matrix.inverse()
    const points=polygon.map(([x,y])=>{
      const p=local.transformPoint({x,y})
      return p.x+','+p.y
    }).join(' ')
    const pathNode=clip.firstElementChild!
    if(pathNode.getAttribute('points')!==points)pathNode.setAttribute('points',points)
    if(group.getAttribute('data-frame-clip')!==frame.id)group.setAttribute('data-frame-clip',frame.id)
    const path='url(#'+clip.id+')'
    if(group.getAttribute('clip-path')!==path)group.setAttribute('clip-path',path)
  }
}

export function FrameLayer({board}:{board:PlaitBoard}){
  const [,refresh]=useState(0)
  const [box,setBox]=useState<Rect|null>(null)
  const drag=useRef<{id:number;start:Point;frame?:Frame;points?:Point[];moved?:boolean}>()
  const active=drawing.has(board)
  const surface=useRef<HTMLDivElement>(null)
  useLayoutEffect(()=>{
    if(active && surface.current)return attachTabletLayer(board,surface.current,()=>{
      drag.current=undefined
      setBox(null)
    })
  },[board,active])
  useToolIndicator(board,active?'frame':undefined)
  const [x,y]=getViewportOrigination(board)??[0,0]
  const zoom=board.viewport.zoom
  function stop(){
    drawing.delete(board)
    drag.current=undefined
    setBox(null)
    refresh(n=>n+1)
  }
  useLayoutEffect(()=>{
    const redraw=()=>refresh(n=>n+1)
    listeners.set(board,redraw)
    const cancel=(e:KeyboardEvent)=>{if(drawing.has(board)&&e.key==='Escape')stop()}
    const outside=(e:globalThis.PointerEvent)=>{
      if(drawing.has(board)&&!(e.target as Element)?.closest('.frame-create,.pen-switch'))stop()
    }
    window.addEventListener('keydown',cancel,true)
    window.addEventListener('pointerdown',outside,true)
    return ()=>{
      listeners.delete(board)
      drawing.delete(board)
      window.removeEventListener('keydown',cancel,true)
      window.removeEventListener('pointerdown',outside,true)
    }
  },[board])
  // SceneLayers rerenders on board.afterChange, including pan and zoom.
  const hadFrames=useRef(false)
  const frames=board.children.filter(isFrame)
  useLayoutEffect(()=>{
    if(!frames.length&&!hadFrames.current)return
    const frame=requestAnimationFrame(()=>{
      applyClips(board)
      hadFrames.current=!!frames.length
    })
    return ()=>cancelAnimationFrame(frame)
  })
  function down(e:PointerEvent,frame?:Frame){
    if(e.button!==0||!e.isPrimary||frame&&isLocked(board,frame)||PlaitBoard.isReadonly(board))return
    e.stopPropagation()
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    if(frame)select(board,[frame])
    drag.current={id:e.pointerId,start:[e.clientX,e.clientY],frame,points:frame?.points}
  }
  function move(e:PointerEvent){
    const d=drag.current
    if(!d||d.id!==e.pointerId)return
    const dx=e.clientX-d.start[0],dy=e.clientY-d.start[1]
    if(!d.frame){
      setBox({x:Math.min(d.start[0],e.clientX),y:Math.min(d.start[1],e.clientY),width:Math.abs(dx),height:Math.abs(dy)})
      return
    }
    if(!d.moved&&Math.hypot(dx,dy)<3)return
    const i=board.children.findIndex(el=>el.id===d.frame!.id)
    if(i<0||board.children[i].locked)return
    const points=d.points!.map(([u,v]):Point=>[u+dx/zoom,v+dy/zoom])
    const batch=d.moved?PlaitHistoryBoard.withMerging:PlaitHistoryBoard.withNewBatch
    batch(board,()=>Transforms.setNode(board,{points},[i]))
    d.moved=true
  }
  function up(e:PointerEvent){
    const d=drag.current
    if(!d||d.id!==e.pointerId)return
    if(!d.frame){
      const b=RectangleClient.getRectangleByPoints([d.start,[e.clientX,e.clientY]])
      if(b.width>=15&&b.height>=15){
        const world={x:x+b.x/zoom,y:y+b.y/zoom,width:b.width/zoom,height:b.height/zoom}
        create(board,world)
      }
    }
    stop()
  }
  return <>
    {frames.map(frame=>{
      const b=bounds(frame)
      const [u,v]=corners(frame)[0]
      return <button type="button" className="frame-title plait-board-attached" key={frame.id}
        disabled={isLocked(board,frame)}
        style={{left:(u-x)*zoom,top:(v-y)*zoom,maxWidth:Math.max(48,b.width*zoom),
          transformOrigin:'left bottom',transform:'translateY(-100%) rotate('+(frame.angle||0)+'rad)'}}
        aria-label={'选择画框 '+frame.moriFrame.name} onPointerDown={e=>down(e,frame)}
        onPointerMove={move} onPointerUp={up} onPointerCancel={stop}
        onDoubleClick={()=>document.querySelector<HTMLInputElement>('.frame-actions input')?.select()}
        onClick={e=>{if(!e.detail&&!frame.locked)select(board,[frame])}}>{frame.moriFrame.name}</button>
    })}
    {active&&<div ref={surface} role="region" aria-label="拖动创建画框" className="frame-create plait-board-attached" onPointerDown={e=>down(e)}
      onPointerMove={move} onPointerUp={up} onPointerCancel={stop}>
      <button type="button" onPointerDown={e=>e.stopPropagation()} onClick={stop}>拖动创建画框 · 取消</button>
      {box&&<div style={{left:box.x,top:box.y,width:box.width,height:box.height}}/>}
    </div>}
  </>
}
