import { BoardTransforms, PlaitBoard, PlaitHistoryBoard, PlaitPointerType, Transforms, clearSelectedElement,
  getHighestGroup, getSelectedElements, type PlaitElement } from '@plait/core'

// Adapted from Excalidraw actionElementLock.ts (9743fa54, MIT). Keep lock
// state in the scene and let Plait batch the resulting operations for undo.
import {ancestors} from './frameGeometry'
const editing=new WeakSet<PlaitBoard>()
// A parent transform carries locked children without unlocking them.
export function withFrameTransform(board:PlaitBoard,change:()=>void){
  if(editing.has(board))return change()
  editing.add(board)
  try{change()}finally{editing.delete(board)}
}
export function rootOf(board:PlaitBoard,e:PlaitElement) {
  if(e.type!=='mind_child')return e
  return board.children[PlaitBoard.findPath(board,e)[0]] || e
}
export function isLocked(board:PlaitBoard,e:PlaitElement) {
  if(e.locked)return true
  const root=rootOf(board,e)
  return !!(root.locked || root.moriFrameId && ancestors(board.children,root).some(p=>p.locked))
}
function targets(board:PlaitBoard,selection:PlaitElement[]) {
  const roots=new Set(selection.map(e=>rootOf(board,e)))
  const groups=new Set([...roots].filter(e=>e.groupId).map(e=>getHighestGroup(board,e)?.id).filter(Boolean))
  if(groups.size)for(const e of board.children) {
    if(e.groupId && groups.has(getHighestGroup(board,e)?.id))roots.add(e)
  }
  return [...roots].filter(e=>e.type!=='group')
}
export function setLock(board:PlaitBoard,selection:PlaitElement[],locked:boolean) {
  if(PlaitBoard.isReadonly(board))return
  const roots=targets(board,selection)
  if(!roots.length)return
  if(locked)BoardTransforms.updatePointerType(board,PlaitPointerType.selection)
  clearSelectedElement(board)
  // Keep a collapsed caret so Plait still receives Undo and Select All after
  // an overlay click. A null selection intentionally blurs the entire board.
  const point=board.selection?.focus ?? roots[0].points?.[0] ?? [0,0] as [number,number]
  Transforms.setSelection(board,{anchor:point,focus:point})
  editing.add(board)
  try{
    PlaitHistoryBoard.withNewBatch(board,()=>{
      for(const e of roots){
        if(!!e.locked===locked)continue
        const index=board.children.findIndex(el=>el.id===e.id)
        if(index!==-1)Transforms.setNode(board,{locked},[index])
      }
    })
  } finally {editing.delete(board)}
}
export function toggleSelectionLock(board:PlaitBoard){
  const elements=getSelectedElements(board)
  if(!elements.length)return
  setLock(board,elements,elements.every(e=>!isLocked(board,e)))
}
export function installLocks(board:PlaitBoard) {
  const {isMovable,isHit,isInsidePoint,isRectangleHit,apply,deleteFragment}=board
  board.isMovable=e=>!isLocked(board,e) && isMovable(e)
  board.isHit=(e,p,strict)=>!isLocked(board,e) && isHit(e,p,strict)
  board.isInsidePoint=(e,p)=>!isLocked(board,e) && isInsidePoint(e,p)
  board.isRectangleHit=(e,s)=>!isLocked(board,e) && isRectangleHit(e,s)
  board.deleteFragment=els=>deleteFragment(els.filter(e=>!isLocked(board,e)))
  board.apply=op=>{
    if('path' in op && !editing.has(board) && PlaitHistoryBoard.isSaving(board)!==false){
      const root=board.children[op.path[0]]
      // Pasting a copied frame remaps child IDs after Plait inserts them.
      // Detaching a deleted frame must also clear references on locked children.
      const membership=op.type==='set_node' && op.path.length===1 &&
        'moriFrameId' in op.newProperties && Object.keys(op.newProperties).length===1
      if(root && !membership && (op.type!=='insert_node'||op.path.length>1) && isLocked(board,root))return
      if(op.type==='move_node' && op.newPath.length>1) {
        const parent=board.children[op.newPath[0]]
        if(parent && isLocked(board,parent))return
      }
    }
    apply(op)
  }
}
