import type { PlaitBoard, PlaitElement } from '@plait/core'
import type { Appearance } from '../packages/react-board/src/ink'
import { ArrowLineShape, BasicShapes, FlowchartSymbols, VectorLinePointerType, VectorLineShape } from '@plait/draw'
import type { StrokeStyle } from '@plait/common'

type ToolStyle = Appearance & {
  strokeColor?:string; fill?:string; strokeWidth?:number; strokeStyle?:StrokeStyle; opacity?:number
}
// Draft settings live on the mounted board, outside the undo history. The
// actual inserted node owns its style, just like an edited or imported node.
const tools=new WeakMap<PlaitBoard,{defaults:()=>Appearance; changes:ToolStyle; lineShape?:VectorLineShape}>()
export function drawingLineShape(board:PlaitBoard) {
  return tools.get(board)?.lineShape ?? VectorLineShape.straight
}
export function setDrawingLineShape(board:PlaitBoard,shape:VectorLineShape) {
  const tool=tools.get(board)
  if(tool)tool.lineShape=shape
}
export function connectDefaults(board:PlaitBoard,defaults:()=>Appearance) {
  tools.set(board,{defaults,changes:{}})
}
export function setDrawingStyle(board:PlaitBoard,patch:ToolStyle){
  const tool=tools.get(board)
  if(tool) Object.assign(tool.changes,patch)
}
export function draftElement(board:PlaitBoard) {
  const tool=tools.get(board)
  const shape=board.pointer
  if(!tool)return
  const geometry=shape!==BasicShapes.text && (Object.values(BasicShapes).includes(shape as BasicShapes) ||
    Object.values(FlowchartSymbols).includes(shape as FlowchartSymbols))
  const arrow=Object.values(ArrowLineShape).includes(shape as ArrowLineShape)
  if(!geometry && !arrow && shape!==VectorLinePointerType.vectorLine)return
  const style = {...tool.defaults(),strokeColor:'#1e1e1e',strokeWidth:2,fill:'#00000000',...tool.changes}
  if(!geometry) {style.fill='#00000000';style.moriFill='solid'}
  return {id:'draft',type:geometry?'geometry':arrow?'arrow-line':'vector-line',shape,...style} as PlaitElement
}
export function applyDrawingStyle(board:PlaitBoard,node:PlaitElement) {
  // Plait uses the same vectorLine pointer for straight segments and curves.
  if(node.type!=='vector-line' && node.shape!==board.pointer)return
  const draft=draftElement(board)
  if(!draft || draft.type!==node.type)return
  const {strokeColor,strokeWidth,strokeStyle,fill,moriInk,moriFill,moriCorner,opacity}=draft
  Object.assign(node,{strokeColor,strokeWidth,moriInk,moriCorner})
  if(strokeStyle)node.strokeStyle=strokeStyle
  if(node.type==='geometry')Object.assign(node,{fill,moriFill})
  if(opacity!=null)node.opacity=opacity
}
