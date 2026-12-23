import { useEffect,useLayoutEffect,useRef,useState,type PointerEvent } from 'react'
import { BoardTransforms,clearSelectedElement,getViewportOrigination,PlaitBoard,PlaitHistoryBoard,PlaitPointerType,
  Transforms,type PlaitElement,type Point } from '@plait/core'
import { BasicShapes,isHitElementInside } from '@plait/draw'
import {isLocked} from './objectLocks'
import {distance,inside} from './gestureMath'
import {createRecognized} from './recognizedElement'
import {paintRegion} from './bucketFill'
import {clipPolygon,intersect,corners,visibleAt} from './frameGeometry'
import {SelectionPanel} from './SelectionPanel'
import {useToolIndicator} from './toolIndicator'
import {useTabletProperties} from './TabletProperties'
import {attachTabletLayer} from '../packages/react-board/src/hooks/use-tablet-input'
import type {Texture} from '../packages/react-board/src/ink'
import './gestureTools.css'

type Kind='lasso'|'bucket'|'shape'
const tools=new WeakMap<PlaitBoard,(kind?:Kind)=>void>()
const hints={lasso:'圈住要选择的对象',bucket:'点按图形或线段围成的区域',shape:'绘制矩形、圆形、菱形、线条和箭头'}
type Paint={fill:string;moriFill:Texture;opacity:number}
const initialPaint:Paint={fill:'#ffec99',moriFill:'solid',opacity:1}
export function stopGesture(board:PlaitBoard){
  tools.get(board)?.()
}
export function startGesture(board:PlaitBoard,kind:Kind){
  if(PlaitBoard.isReadonly(board))return
  BoardTransforms.updatePointerType(board,PlaitPointerType.selection)
  clearSelectedElement(board)
  Transforms.setSelection(board,null)
  tools.get(board)?.(kind)
}
// Excalidraw lasso/utils.ts and element/src/bucketFill.ts (MIT, 9743fa54):
// select the visible bounds, paint the uppermost hit. Plait's own engine
// tests shape interiors even when transparent, including rotated flow symbols.
function contained(board:PlaitBoard,e:PlaitElement,polygon:Point[]){
  if(e.type==='group'||e.moriFrame||e.moriEmbed||isLocked(board,e))return false
  const b=board.getRectangle(e)
  if(!b)return false
  const outline=e.points?.length===2 && e.type==='geometry'?corners(e):
    [[b.x,b.y],[b.x+b.width,b.y],[b.x+b.width,b.y+b.height],[b.x,b.y+b.height]] as Point[]
  const clip=clipPolygon(board.children,e)
  const visible=clip?intersect(outline,clip):outline
  return visible.length>0&&visible.every(p=>inside(p,polygon))
}
function paint(board:PlaitBoard,p:Point,style:Paint){
  if(paintRegion(board,p,style.fill,style))return ''
  for(let i=board.children.length-1;i>=0;i--){
    const e=board.children[i]
    if(e.type!=='geometry'||e.moriFrame||e.shape===BasicShapes.text)continue
    if(!visibleAt(board,e,p))continue
    if(!isHitElementInside(board,e,p))continue
    if(isLocked(board,e)||e.moriEmbed)return '此对象不可填色'
    if(e.fill!==style.fill||e.moriFill!==style.moriFill||e.opacity!==style.opacity)
      PlaitHistoryBoard.withNewBatch(board,()=>Transforms.setNode(board,style,[i]))
    return ''
  }
  return '请点按封闭区域，检查边线是否相接'
}

export function GestureOverlay({board}:{board:PlaitBoard}){
  const [kind,setKind]=useState<Kind>()
  const tablet=useTabletProperties()
  useToolIndicator(board,kind)
  const [paintStyle,setPaintStyle]=useState(initialPaint)
  const [style,setStyle]=useState<Partial<PlaitElement>>({strokeColor:'#1e1e1e',strokeWidth:2,fill:'#00000000',moriInk:'ink'})
  const [hint,setHint]=useState('')
  const stroke=useRef<{id:number;points:Point[]}>()
  const path=useRef<SVGPolylineElement>(null)
  const surface=useRef<HTMLDivElement>(null)
  const persistentLasso=tablet&&kind==='lasso'
  useLayoutEffect(()=>{
    if(kind && surface.current)return attachTabletLayer(board,surface.current,reset,persistentLasso?begin:undefined)
  },[board,kind,persistentLasso])
  function reset(){
    stroke.current=undefined
    path.current?.removeAttribute('points')
  }
  function cancelContact(e:PointerEvent){
    if(stroke.current?.id===e.pointerId)reset()
  }
  function switchTool(next?:Kind){
    reset()
    setHint('')
    setKind(next)
  }
  useEffect(()=>{
    tools.set(board,switchTool)
    function key(e:KeyboardEvent){
      if(document.querySelector('.ex-color-popup'))return
      if(e.key!=='Escape'&&(e.target as Element)?.closest?.('input,textarea,[contenteditable=true]'))return
      if(e.key==='Escape'||(!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key.length===1&&!['g','s'].includes(e.key.toLowerCase())))switchTool()
    }
    function outside(e:globalThis.PointerEvent){
      if(persistentLasso && e.target instanceof Element &&
        (PlaitBoard.getHost(board).contains(e.target)||e.target.closest('.ex-properties')))return
      if(!(e.target as Element)?.closest('.gesture-layer,.excalidraw-eye-dropper-backdrop,[data-tool-group],.tool-popover-content,.pen-switch'))switchTool()
    }
    window.addEventListener('keydown',key,true)
    window.addEventListener('pointerdown',outside,true)
    return ()=>{
      tools.delete(board)
      window.removeEventListener('keydown',key,true)
      window.removeEventListener('pointerdown',outside,true)
    }
  },[board,persistentLasso])
  if(!kind)return null
  function world([u,v]:Point):Point{
    const [x,y]=getViewportOrigination(board)??[0,0]
    return [x+u/board.viewport.zoom,y+v/board.viewport.zoom]
  }
  function begin(e:globalThis.PointerEvent){
    const target=surface.current
    if(!target||(e.target as Element).closest('.ex-properties')||e.button!==0||stroke.current||!e.isPrimary)return
    if(persistentLasso)e.stopPropagation()
    e.preventDefault()
    if(document.activeElement instanceof HTMLElement && target.contains(document.activeElement))document.activeElement.blur()
    target.setPointerCapture(e.pointerId)
    setHint('')
    stroke.current={id:e.pointerId,points:[[e.clientX,e.clientY]]}
  }
  function move(e:PointerEvent){
    const s=stroke.current
    if(!s||s.id!==e.pointerId||kind==='bucket')return
    const previous=s.points.length
    const append=({clientX,clientY}:globalThis.PointerEvent)=>{
      const p:Point=[clientX,clientY]
      if(distance(s.points[s.points.length-1],p)>=2)s.points.push(p)
    }
    // Fast Pencil strokes can contain an entire corner between two frames.
    if(e.pointerType==='pen'){
      let samples:globalThis.PointerEvent[]=[]
      try{samples=e.nativeEvent.getCoalescedEvents?.()??[]}catch{/* Parent event remains usable. */}
      samples.forEach(append)
    }
    append(e.nativeEvent)
    if(s.points.length!==previous)path.current?.setAttribute('points',s.points.join(' '))
  }
  function finish(e:PointerEvent){
    const s=stroke.current
    if(!s||s.id!==e.pointerId)return
    reset()
    if(PlaitBoard.isReadonly(board))return switchTool()
    const end:Point=[e.clientX,e.clientY]
    const points=s.points
    points.push(end)
    if(kind==='bucket'){
      if(distance(points[0],end)<12){
        const point=world(end)
        // Restore keyboard focus without selecting the underlying shape.
        Transforms.addSelectionWithTemporaryElements(board,[])
        setHint(paint(board,point,paintStyle))
      }
      return
    }
    if(kind==='lasso'){
      const polygon=points.map(world)
      const selected=board.children.filter(el=>contained(board,el,polygon))
      if(selected.length)Transforms.addSelectionWithTemporaryElements(board,selected)
      else if(tablet){
        clearSelectedElement(board)
        Transforms.setSelection(board,null)
      }
      if(tablet)return
    }else{
      const el=createRecognized(points,world,e.altKey?undefined:board)
      if(!el)return setHint('未识别，请再画一次')
      Object.assign(el,style)
      if(el.type!=='geometry')el.fill='#00000000'
      Transforms.insertNode(board,el,[board.children.length])
      if(tablet)return
      Transforms.addSelectionWithTemporaryElements(board,[el])
    }
    switchTool()
  }
  return <div ref={surface} className="gesture-layer plait-board-attached" data-tool={kind}
    data-persistent={persistentLasso||undefined} onPointerDown={e=>begin(e.nativeEvent)}
    onPointerMove={move} onPointerUp={finish} onPointerCancel={cancelContact} onLostPointerCapture={cancelContact}>
    <svg width="100%" height="100%"><polyline ref={path} strokeWidth={kind==='lasso'?1.5:style.strokeWidth??2}
      strokeLinecap="round" strokeLinejoin="round"
      stroke={kind==='lasso'?'#6965db':style.strokeColor} strokeDasharray={kind==='lasso'?'5 4':undefined}
      fill={kind==='lasso'?'#6965db16':'none'}/></svg>
    {kind!=='lasso' && <SelectionPanel key={kind} board={board} dockRight={false} hasText={false}
      hasStroke={kind==='shape'} hasFill extras={null} mindActions={null} arrowActions={null}
      draft={kind==='bucket'?{id:'bucket',type:'freehand',shape:'nibPen',moriRegion:true,...paintStyle}:
        {id:'shape',type:'geometry',shape:'gesture',...style}}
      onToolChange={changes=>kind==='bucket'?setPaintStyle(p=>({...p,...changes})):setStyle(s=>({...s,...changes}))}/>}
    <div className="gesture-options" onPointerDown={e=>e.stopPropagation()}>
      <span role="status">{hint||hints[kind]}</span>
      <button type="button" onClick={()=>switchTool()}>{kind==='bucket'?'完成':'取消'}</button>
    </div>
  </div>
}
