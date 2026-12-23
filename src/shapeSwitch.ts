// Excalidraw 9743fa54 ConvertElementTypePopup: generic shape conversions.
import { getSelectedElements, PlaitBoard, PlaitHistoryBoard, Transforms, type PlaitElement, type Point } from '@plait/core'
import { PlaitDrawElement } from '@plait/draw'
import { isLocked } from './objectLocks'

type Shape = 'rectangle' | 'diamond' | 'ellipse'
export function shapeKind(element:PlaitElement) {
  return element.shape==='roundRectangle'?'rectangle':element.shape
}

export function canSwitchShapes(board:PlaitBoard,selected:PlaitElement[]) {
  return selected.length>0 && !PlaitBoard.isReadonly(board) && selected.every(el=>
    el.type==='geometry' && !el.moriFrame && !el.moriEmbed && !isLocked(board,el) &&
    el.points?.length===2 && ['rectangle','diamond','ellipse'].includes(shapeKind(el)))
}

// Plait handles store normalized coordinates before rotation. Project along
// the same ray in that space, independent of size, angle or aspect ratio.
function projected([u,v]:Point,shape:Shape):Point {
  const x=u-.5, y=v-.5
  const radius=shape==='diamond'?Math.abs(x)+Math.abs(y)
    :shape==='ellipse'?Math.hypot(x,y):Math.max(Math.abs(x),Math.abs(y))
  if(!radius || Math.abs(radius-.5)<1e-8)return [u,v]
  return [.5+x/(2*radius),.5+y/(2*radius)]
}

export function switchShapes(board:PlaitBoard,shape:Shape) {
  const selected=getSelectedElements(board)
  if(!canSwitchShapes(board,selected))return
  const changes=selected.filter(el=>shapeKind(el)!==shape)
  if(!changes.length)return
  const ids=new Set(changes.map(el=>el.id))
  PlaitHistoryBoard.withNewBatch(board,()=>{
    for(const el of changes) {
      const retainRound=el.shape==='roundRectangle' && (!el.moriCorner || el.moriCorner==='native')
      Transforms.setNode(board,retainRound?{shape,moriCorner:'round'}:{shape},PlaitBoard.findPath(board,el))
    }
    // Match both ends by boundId, including connectors between two changed nodes.
    board.children.forEach((el,index)=>{
      if(!PlaitDrawElement.isArrowLine(el) || isLocked(board,el))return
      const patch:Partial<typeof el>={}
      for(const end of ['source','target'] as const) {
        const handle=el[end]
        if(!handle.boundId || !ids.has(handle.boundId) || !handle.connection)continue
        const connection=projected(handle.connection,shape)
        if(connection[0]!==handle.connection[0] || connection[1]!==handle.connection[1]) {
          patch[end]={...handle,connection}
        }
      }
      if(patch.source || patch.target)Transforms.setNode(board,patch,[index])
    })
  })
}
