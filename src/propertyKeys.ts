// Adapted from Excalidraw 9743fa54 actionStyles, actionZindex and App (MIT).
import { useEffect, useState } from 'react'
import { getSelectedElements, PlaitBoard, PlaitHistoryBoard, Transforms, type PlaitElement } from '@plait/core'
import { StrokeStyle } from '@plait/common'
import { getCurrentStrokeColor, getCurrentFill } from '../packages/drawnix/src/utils/property'
import { cornerOf, inkOf, textureOf } from '../packages/react-board/src/ink'

const styled = (e:PlaitElement)=>['geometry','arrow-line','vector-line'].includes(e.type!) && e.shape !== 'text' && !e.locked
function readStyle(board:PlaitBoard,e:PlaitElement) {
  return {
    strokeWidth:e.strokeWidth??2,strokeStyle:e.strokeStyle??StrokeStyle.solid,
    strokeColor:getCurrentStrokeColor(board,e),opacity:e.opacity??1,
    moriCorner:cornerOf(e),moriInk:inkOf(e),
    ...(e.type==='geometry' && {fill:getCurrentFill(board,e),moriFill:textureOf(e)})
  }
}
// Like Excalidraw, keep styles separate from the OS clipboard and scene files.
let copied:ReturnType<typeof readStyle>|undefined

export function usePropertyKeys(board:PlaitBoard,drawing:boolean) {
  const [message,setMessage]=useState('')
  useEffect(()=>{
    if(!message)return
    const timer=setTimeout(()=>setMessage(''),1500)
    return ()=>clearTimeout(timer)
  },[message])
  useEffect(()=>{
    function handle(e:KeyboardEvent) {
      if(e.isComposing || e.defaultPrevented || PlaitBoard.hasBeenTextEditing(board) ||
        PlaitBoard.isReadonly(board) || (e.target as Element)?.closest?.('input,textarea,[contenteditable=true],select,.mori-ui,[role=dialog]') ||
        document.querySelector('.mori-ui .pane,.ex-color-popup,[aria-modal=true],.ex-zoom-menu'))return
      const mod=e.metaKey||e.ctrlKey
      const items=getSelectedElements(board)
      const key=e.key.toLowerCase()
      if(!mod && !e.altKey && !e.shiftKey && (key==='s'||key==='g')) {
        const name=key==='s'?'描边调色板':'背景调色板'
        const trigger=document.querySelector<HTMLButtonElement>('.ex-properties [aria-label="'+name+'"]')
        if(!trigger?.getClientRects().length)return
        trigger.click()
      }else if(!mod || drawing || !items.length)return
      else if(e.altKey && !e.shiftKey && (e.code==='KeyC'||e.code==='KeyV')) {
        const targets=items.filter(styled)
        if(!targets.length)return
        if(e.code==='KeyC') {
          copied=readStyle(board,targets[0])
          setMessage('已复制图形样式')
        }else if(copied) {
          const {fill,moriFill,...line}=copied
          PlaitHistoryBoard.withNewBatch(board,()=>{
            for(const el of targets){
              const patch=el.type==='geometry' && moriFill ? {...line,moriFill,fill} : line
              Transforms.setNode(board,patch,PlaitBoard.findPath(board,el))
            }
          })
          setMessage('已应用图形样式')
        } else setMessage('请先复制图形样式')
      }else if((e.code==='BracketLeft'||e.code==='BracketRight') && items.every(el=>board.children.includes(el))) {
        const top=e.code==='BracketRight'
        const move=e.shiftKey||e.altKey?(top?Transforms.moveToTop:Transforms.moveToBottom):(top?Transforms.moveUp:Transforms.moveDown)
        move(board)
      }else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown',handle,true)
    return ()=>window.removeEventListener('keydown',handle,true)
  },[board,drawing])
  return message
}
