import { preferences } from './profile.ts'
// Excalidraw 9743fa54 HintViewer and App.flowchart (MIT). Use Plait's native
// selection and connector model so the new branch is editable in both modes.
import { useEffect, useState } from 'react'
import { BoardTransforms, clearSelectedElement, getSelectedElements, getViewportOrigination,
  PlaitBoard, PlaitHistoryBoard, PlaitPointerType, Transforms, type PlaitElement, type Point } from '@plait/core'
import { ArrowLineMarkerType, ArrowLineShape, BasicShapes, createArrowLineElement,
  createGeometryElement, VectorLinePointerType } from '@plait/draw'
import './canvasChrome.css'

const directions:Record<string,Point> = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}
function flowNode(e?:PlaitElement) {
  return e?.type === 'geometry' && !e.moriFrame && !e.moriEmbed && !e.locked && !e.groupId && !e.angle &&
    ['rectangle','roundRectangle','process','decision','diamond','ellipse'].includes(e.shape) && e.points?.length === 2
}
function bounds(e:PlaitElement) {
  const [[x,y],[u,v]]=e.points!
  return {cx:(x+u)/2,cy:(y+v)/2,w:Math.abs(x-u),h:Math.abs(y-v)}
}
function select(board:PlaitBoard,e:PlaitElement) {
  clearSelectedElement(board)
  Transforms.addSelectionWithTemporaryElements(board,[e])
  const {cx,cy,w,h}=bounds(e)
  const [x,y]=getViewportOrigination(board) ?? [0,0]
  const z=board.viewport.zoom
  const box=PlaitBoard.getBoardContainer(board).getBoundingClientRect()
  if ((cx-w/2-x)*z<24 || (cy-h/2-y)*z<96 || (cx+w/2-x)*z>box.width-60 || (cy+h/2-y)*z>box.height-60)
    BoardTransforms.moveToCenter(board,[cx,cy])
}
function follow(board:PlaitBoard,src:PlaitElement,[dx,dy]:Point) {
  const {cx,cy}=bounds(src)
  const ids=new Set(board.children.flatMap(e=>e.source?.boundId===src.id?[e.target?.boundId]:
    e.target?.boundId===src.id?[e.source?.boundId]:[]))
  let nearest:PlaitElement|undefined, score=Infinity
  for(const el of board.children){
    if(!ids.has(el.id)||!flowNode(el)) continue
    const b=bounds(el), x=b.cx-cx, y=b.cy-cy
    const forward=x*dx+y*dy, sideways=Math.abs(dx*y-dy*x)
    if(forward>0 && forward>=sideways && forward+sideways<score) {
      score=forward+sideways
      nearest=el
    }
  }
  if(nearest) select(board,nearest)
}
function branch(src:PlaitElement,[dx,dy]:Point,existing:PlaitElement[]) {
  const {cx,cy,w,h}=bounds(src)
  const x=cx+dx*(w+100), y=cy+dy*(h+100)
  let tx=x,ty=y
  const boxes=existing.filter(e=>e.points?.length===2 && !e.source).map(bounds)
  for(let n=1;boxes.some(b=>Math.abs(b.cx-tx)<(b.w+w)/2+12 && Math.abs(b.cy-ty)<(b.h+h)/2+12);n++){
    const offset=(n%2?1:-1)*Math.ceil(n/2)
    tx=x+Math.abs(dy)*offset*(w+36)
    ty=y+Math.abs(dx)*offset*(h+36)
  }
  const {strokeWidth,strokeStyle,strokeColor,fill,moriInk,moriCorner,moriFill,opacity}=src
  const target=createGeometryElement(src.shape,[[tx-w/2,ty-h/2],[tx+w/2,ty+h/2]],'',{strokeWidth,strokeColor,fill})
  Object.assign(target,{strokeStyle,moriInk,moriCorner,moriFill,opacity})
  const line=createArrowLineElement(ArrowLineShape.elbow,
    [[cx+dx*w/2,cy+dy*h/2],[tx-dx*w/2,ty-dy*h/2]],
    {boundId:src.id, connection:[(dx+1)/2,(dy+1)/2],marker:ArrowLineMarkerType.none},
    {boundId:target.id, connection:[(1-dx)/2,(1-dy)/2],marker:ArrowLineMarkerType.arrow},[],{strokeWidth,strokeColor})
  Object.assign(line,{moriInk,moriCorner})
  return [target,line]
}

export function CanvasHints({board}:{board:PlaitBoard}) {
  const [pending,setPending]=useState<PlaitElement[]>([])
  useEffect(()=>{
    let source:PlaitElement|undefined, nodes:PlaitElement[]=[]
    const cancel=()=>{source=undefined;nodes=[];setPending([])}
    const allowed=()=>!PlaitBoard.isReadonly(board) && !PlaitBoard.hasBeenTextEditing(board) &&
      board.pointer===PlaitPointerType.selection && !document.querySelector('.mori-ui .pane, [aria-modal="true"], .ex-color-popup')
    const keydown=(e:KeyboardEvent)=>{
      if(e.key==='Escape' && nodes.length){e.preventDefault();e.stopPropagation();cancel();return}
      if(!directions[e.key]||e.shiftKey||!(e.ctrlKey||e.metaKey||e.altKey)||e.isComposing||
        (e.target as Element)?.closest('input,textarea,select,[contenteditable=true],.mori-ui,.ex-properties')||!allowed()) return
      const chosen=getSelectedElements(board)
      if(chosen.length!==1||!flowNode(chosen[0]))return
      e.preventDefault();e.stopPropagation()
      if(e.altKey) {follow(board,chosen[0],directions[e.key]);return}
      if(e.repeat)return
      source=chosen[0]
      nodes=[...nodes,...branch(source,directions[e.key],[...board.children,...nodes])]
      setPending(nodes)
    }
    const keyup=(e:KeyboardEvent)=>{
      if(e.ctrlKey||e.metaKey||!nodes.length)return
      if(allowed() && source===getSelectedElements(board)[0] && board.children.includes(source)){
        PlaitHistoryBoard.withNewBatch(board,()=>{
          for(const node of nodes) Transforms.insertNode(board,node,[board.children.length])
          select(board,nodes[0])
        })
      }
      cancel()
    }
    const interrupt=()=>{if(nodes.length)cancel()}
    window.addEventListener('keydown',keydown,true)
    window.addEventListener('keyup',keyup,true)
    window.addEventListener('blur',interrupt)
    window.addEventListener('pointerdown',interrupt,true)
    return ()=>{
      window.removeEventListener('keydown',keydown,true)
      window.removeEventListener('keyup',keyup,true)
      window.removeEventListener('blur',interrupt)
      window.removeEventListener('pointerdown',interrupt,true)
    }
  },[board])
  if(PlaitBoard.isReadonly(board)||PlaitBoard.hasBeenTextEditing(board))return null
  const selected=getSelectedElements(board)
  const pointer=board.pointer
  const [x,y]=getViewportOrigination(board)??[0,0], z=board.viewport.zoom
  const touch=matchMedia('(pointer:coarse)').matches
  const hint=pending.length ? <>松开修饰键创建分支，按 <kbd>Esc</kbd> 取消</> :
    pointer===VectorLinePointerType.vectorLine ? <>拖动画线，点按添加折点，双击或按 Enter 完成</> :
    pointer===PlaitPointerType.hand ? (touch ? <>单指拖动画布，双指捏合缩放</> : <>拖动平移画布，按 <kbd>V</kbd> 返回选择工具</>) :
    pointer===BasicShapes.text ? <>点击画布添加文字</> :
    pointer==='feltTipPen' ? (touch && preferences.getItem('mori-pen-only')==='1'
      ? <>用笔书写，双指拖动平移，捏合缩放</> : <>按下并拖动，完成后松开</>) :
    pointer!==PlaitPointerType.selection ? null :
    touch && selected.length===1 && flowNode(selected[0]) ? <>双击编辑文字，拖动连接点绘制箭头</> :
    touch && selected.length===1 && selected[0].type==='mind' ? <>双击编辑主题，轻点加号添加子主题</> :
    selected.length===1 && flowNode(selected[0]) ? <>按 <kbd>Enter</kbd> 添加文本，按 <kbd>Ctrl + ↑ ↓ ← →</kbd> 创建流程图</> :
    selected.length===1 && selected[0].type==='mind' ? <>按 <kbd>Tab</kbd> 添加子主题，按 <kbd>Enter</kbd> 添加同级主题</> :
    !selected.length && board.children.length ? (matchMedia('(pointer:coarse)').matches
      ? <>拖动空白处框选，双指平移或缩放</> : <>按住空格或鼠标中键拖动画布，或使用抓手工具</>) : null
  return <>
    {hint && <div className="HintViewer"><span>{hint}</span></div>}
    {pending.length>0 && <svg className="flow-preview" aria-hidden="true">
      <g transform={'scale('+z+') translate('+(-x)+' '+(-y)+')'}>
        {pending.map(e=>{
          if(e.source){const [[x1,y1],[x2,y2]]=e.points!;return <path key={e.id} d={'M'+x1+' '+y1+' L'+x2+' '+y2}/>}
          const b=bounds(e)
          return <rect key={e.id} x={b.cx-b.w/2} y={b.cy-b.h/2} width={b.w} height={b.h} rx={9}/>
        })}
      </g>
    </svg>}
  </>
}
