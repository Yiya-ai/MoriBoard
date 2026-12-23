// Adapted to Plait from Excalidraw 9743fa54 actionFlip and actionBoundText (MIT).
import {
  clearSelectedElement, getRectangleByElements, getSelectedElements, idCreator, PlaitBoard,
  PlaitHistoryBoard, RectangleClient, Transforms, type PlaitElement, type Point,
} from '@plait/core'
import { getCustomTextRectangle, getTextRectangle, PlaitDrawElement, ShapeDefaultSpace } from '@plait/draw'
import { Node } from 'slate'
import { isLocked } from './objectLocks'

// Mirror the geometry, never the glyphs of an attached label. Shapes with
// only one axis of symmetry can use a half turn around that same local axis.
const both = new Set(['rectangle','roundRectangle','ellipse','diamond','process','decision',
  'connector','hexagon','octagon','terminal','cross','twoWayArrow','predefinedProcess','text'])
const upright = new Set(['triangle','trapezoid','star','pentagon','merge'])
const sideways = new Set(['pentagonArrow','processArrow','delay'])
const isArrowShape = (shape:string) => shape==='leftArrow' || shape==='rightArrow'

export function canMirror(board:PlaitBoard, items:PlaitElement[]) {
  return !PlaitBoard.isReadonly(board) && items.length>0 && items.every(e=>{
    if (!e.points?.length || e.moriFrame || e.moriEmbed || isLocked(board,e)) return false
    if (e.type==='freehand' || PlaitDrawElement.isLine(e)) return true
    return e.type==='geometry' && e.points.length===2 &&
      (both.has(e.shape) || upright.has(e.shape) || sideways.has(e.shape) || isArrowShape(e.shape))
  })
}

export function mirrorSelection(board:PlaitBoard, horizontal:boolean) {
  const items=getSelectedElements(board)
  if (!canMirror(board,items) || PlaitBoard.hasBeenTextEditing(board)) return false
  const axis=horizontal?0:1
  const box=getRectangleByElements(board,items,false)
  const center=RectangleClient.getCenterPoint(box)
  const mirror=([x,y]:Point):Point=>horizontal?[2*center[0]-x,y]:[x,2*center[1]-y]
  const owners=new Map<string,number>()
  const onlyBound=items.every(el=>PlaitDrawElement.isArrowLine(el) && (el.source.boundId || el.target.boundId))
  // Read all points before mutating any nodes: Plait also moves connectors
  // during a shape change, which would otherwise apply the reflection twice.
  const patches=new Map<string,Partial<PlaitElement>>()
  for(const el of items) {
    if (onlyBound) {
      patches.set(el.id,{source:{...el.source,marker:el.target.marker},target:{...el.target,marker:el.source.marker}})
      continue
    }
    const patch:Partial<PlaitElement>={points:el.points!.map(mirror)}
    if(el.type==='geometry') {
      patch.points=RectangleClient.getPoints(RectangleClient.getRectangleByPoints(patch.points!))
      const localAxis=upright.has(el.shape)?0:sideways.has(el.shape)?1:axis
      owners.set(el.id,localAxis)
      if(horizontal && isArrowShape(el.shape)) patch.shape=el.shape==='leftArrow'?'rightArrow':'leftArrow'
      if(localAxis!==axis || el.angle) patch.angle=((localAxis===axis?0:Math.PI)-(el.angle??0)+Math.PI*2)%(Math.PI*2)
    } else if(el.angle) patch.angle=(2*Math.PI-el.angle)%(2*Math.PI)
    patches.set(el.id,patch)
  }
  if(!onlyBound) for(const el of board.children) {
    if(!PlaitDrawElement.isArrowLine(el) || isLocked(board,el))continue
    const patch=patches.get(el.id)??{}
    for(const key of ['source','target'] as const) {
      const handle=el[key]
      if(!handle.boundId)continue
      const localAxis=owners.get(handle.boundId)
      if(localAxis!==undefined && handle.connection) {
        const connection:Point=[...handle.connection]
        connection[localAxis]=1-connection[localAxis]
        patch[key]={...handle,connection}
        patches.set(el.id,patch)
      } else if(patch.points) {
        // An attachment outside the selection stays pinned to its owner.
        const index=key==='source'?0:el.points.length-1
        patch.points[index]=el.points[index]
      }
    }
  }
  PlaitHistoryBoard.withNewBatch(board,()=>{
    board.children.forEach((el,i)=>{
      const patch=patches.get(el.id)
      if(patch)Transforms.setNode(board,patch,[i])
    })
  })
  return true
}

const containers=new Set(['rectangle','roundRectangle','ellipse','diamond','process','decision','connector'])
const hasText=(item:PlaitElement)=>!!item.text && !!Node.string(item.text).trim()
export function textContainerAction(board:PlaitBoard, items:PlaitElement[]) {
  if(PlaitBoard.isReadonly(board) || !items.length || items.length>2 || items.some(el=>
    el.type!=='geometry' || el.moriFrame || el.moriEmbed || el.groupId || isLocked(board,el)))return
  const text=items.find(PlaitDrawElement.isText)
  const container=items.find(el=>containers.has(el.shape))
  if(items.length===1) {
    if(text && hasText(text))return '文字套框'
    if(container && hasText(container))return '分离文字'
  }
  if(text && container && hasText(text) && !hasText(container) &&
      !board.children.some(el=>el.source?.boundId===text.id || el.target?.boundId===text.id))return '绑定文字'
}

function labelBounds(board:PlaitBoard,container:PlaitElement) {
  if(container.shape==='diamond'||container.shape==='decision')return getCustomTextRectangle(board,container,.5)
  if(container.shape==='ellipse'||container.shape==='connector')return getCustomTextRectangle(board,container,.75)
  return getTextRectangle(board,container)
}

export function applyTextContainer(board:PlaitBoard) {
  const items=getSelectedElements(board)
  const action=textContainerAction(board,items)
  if(!action || PlaitBoard.hasBeenTextEditing(board))return
  const text=items.find(PlaitDrawElement.isText)!
  const container=items.find(el=>containers.has(el.shape))!
  const select=(...changed:PlaitElement[])=>{
    const current=board.children.filter(el=>changed.some(item=>item.id===el.id))
    clearSelectedElement(board)
    Transforms.addSelectionWithTemporaryElements(board,current)
  }
  PlaitHistoryBoard.withNewBatch(board,()=>{
    if(action==='文字套框') {
      const rect=RectangleClient.getRectangleByPoints(text.points!)
      const points=RectangleClient.getPoints({x:rect.x-12,y:rect.y-10,width:rect.width+24,height:rect.height+20})
      Transforms.setNode(board,{shape:'rectangle',autoSize:undefined,points,strokeWidth:1,
        strokeColor:'#1e1e1e',fill:'#00000000',text:{...text.text,align:'center'}},PlaitBoard.findPath(board,text))
      select(text)
    } else if(action==='绑定文字') {
      const next={...container,text:{...text.text,align:'center'}}
      const rect=RectangleClient.getRectangleByPoints(container.points!)
      const needed=labelBounds(board,next).height+ShapeDefaultSpace.rectangleAndText*2
      const height=Math.max(rect.height,needed)
      const points=RectangleClient.getPoints({...rect,height,y:rect.y-(height-rect.height)/2})
      const textIndex=board.children.indexOf(text)
      Transforms.setNode(board,{text:next.text,points},PlaitBoard.findPath(board,container))
      Transforms.removeNode(board,[textIndex])
      select(container)
    } else {
      const rect=labelBounds(board,container)
      const padding=ShapeDefaultSpace.rectangleAndText
      const points=RectangleClient.getPoints({...rect,x:rect.x-padding,width:rect.width+2*padding})
      const label:PlaitElement={id:idCreator(),type:'geometry',shape:'text',autoSize:false,points,
        angle:container.angle??0,opacity:container.opacity??1,text:structuredClone(container.text)}
      if(container.moriFrameId)label.moriFrameId=container.moriFrameId
      Transforms.setNode(board,{text:{type:'paragraph',align:'center',children:[{text:''}]}},PlaitBoard.findPath(board,container))
      Transforms.insertNode(board,label,[board.children.length])
      // Keep both objects selected, just like Excalidraw. Users can either
      // rebind immediately or click the independent label to move it.
      select(container,label)
    }
  })
}
