// Adapted from Excalidraw 9743fa54 actionStyles, actionZindex and App (MIT).
import { useCallback, useEffect, useState } from 'react'
import { Node, type Element as Paragraph } from 'slate'
import { getSelectedElements, PlaitBoard, PlaitHistoryBoard, Transforms, type PlaitElement } from '@plait/core'
import { StrokeStyle } from '@plait/common'
import { getCurrentStrokeColor, getCurrentFill } from '../packages/drawnix/src/utils/property'
import { cornerOf, inkOf, textureOf } from '../packages/react-board/src/ink'
import { isLocked } from './objectLocks'
import { textWidthMode, toggleTextWidth } from './autoWidth'
import { mirrorSelection } from './selectionActions'

export const canTransferStyle = (board:PlaitBoard,e:PlaitElement)=>
  ['geometry','arrow-line','vector-line','freehand'].includes(e.type!) &&
  !e.moriFrame && !e.moriEmbed && !e.moriRegion && !isLocked(board,e)

const textKeys=['font-family','font-size','bold','italic','underlined','color','strike','code'] as const
function readLabel(text?:Paragraph) {
  if (!text) return
  for (const [leaf] of Node.texts(text)) {
    const marks:Record<string,unknown>=leaf
    if (leaf.text) return Object.fromEntries(textKeys.map(key=>[key,marks[key]]))
  }
}
function applyLabel(text:Paragraph,marks:Record<string,unknown>) {
  // Retain the target's words, links and paragraph structure, including nested marks.
  const next=structuredClone(text)
  for(const [leaf] of Node.texts(next)) {
    const target:Record<string,unknown>=leaf
    for(const key of textKeys) {
      if(marks[key]===undefined) delete target[key]
      else target[key]=marks[key]
    }
  }
  return next
}
function readStyle(board:PlaitBoard,e:PlaitElement) {
  return {
    opacity:e.opacity??1,
    label:readLabel(e.text??e.texts?.[0]?.text),
    stroke:e.shape==='text'?undefined:{strokeWidth:e.strokeWidth??2,strokeColor:getCurrentStrokeColor(board,e)},
    line:e.shape==='text'||e.type==='freehand'?undefined:{
      strokeStyle:e.strokeStyle??StrokeStyle.solid,moriCorner:cornerOf(e),moriInk:inkOf(e)
    },
    surface:e.type==='geometry' && e.shape!=='text'?{fill:getCurrentFill(board,e),moriFill:textureOf(e)}:undefined,
    arrow:e.type==='arrow-line'?{source:e.source.marker,target:e.target.marker}:undefined,
    pen:e.type==='freehand'?{
      moriBrush:e.moriBrush,moriPressure:e.moriPressure,moriDynamics:structuredClone(e.moriDynamics),
      moriTip:structuredClone(e.moriTip),moriNib:e.moriNib,moriPattern:e.moriPattern,moriInkVersion:e.moriInkVersion,moriAdaptiveInk:e.moriAdaptiveInk,fill:e.fill
    }:undefined
  }
}
// Like Excalidraw, keep styles separate from the OS clipboard and scene files.
let copied:ReturnType<typeof readStyle>|undefined

function applyStyle(board:PlaitBoard,el:PlaitElement,style:ReturnType<typeof readStyle>) {
  const patch:Partial<PlaitElement>={opacity:style.opacity}
  if(el.shape!=='text') {
    Object.assign(patch,style.stroke,el.type==='freehand'?style.pen:style.line)
    if(el.type==='geometry')Object.assign(patch,style.surface)
    if(el.type==='arrow-line' && style.arrow) {
      patch.source={...el.source,marker:style.arrow.source}
      patch.target={...el.target,marker:style.arrow.target}
    }
  }
  const {label}=style
  if(label) {
    if(el.text) patch.text=applyLabel(el.text,label)
    if(el.texts?.length) patch.texts=el.texts.map((item:{text:Paragraph})=>({...item,text:applyLabel(item.text,label)}))
  }
  Transforms.setNode(board,patch,PlaitBoard.findPath(board,el))
}

export function usePropertyKeys(board:PlaitBoard,drawing:boolean) {
  const [message,setMessage]=useState('')
  const autoWidth=useCallback(()=>!drawing && toggleTextWidth(board),[board,drawing])
  const widthMode=drawing ? undefined : textWidthMode(board)
  const transfer=useCallback((action:'copy'|'paste')=>{
    if(drawing || PlaitBoard.isReadonly(board) || PlaitBoard.hasBeenTextEditing(board))return false
    const targets=getSelectedElements(board).filter(el=>canTransferStyle(board,el))
    if(!targets.length)return false
    const style=copied
    if(action==='copy'){
      copied=readStyle(board,targets[0])
      setMessage('已复制图形样式')
    }else if(style){
      PlaitHistoryBoard.withNewBatch(board,()=>{
        for(const el of targets)applyStyle(board,el,style)
      })
      setMessage('已应用图形样式')
    }else setMessage('请先复制图形样式')
    return true
  },[board,drawing])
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
      }else if(!mod && e.altKey && !e.shiftKey && e.code==='KeyW') {
        if(e.repeat || !autoWidth())return
      }else if(!mod && !drawing && !e.altKey && e.shiftKey && (e.code==='KeyH'||e.code==='KeyV')) {
        if(e.repeat || !mirrorSelection(board,e.code==='KeyH'))return
      }else if(!mod || drawing || !items.length)return
      else if(e.altKey && !e.shiftKey && (e.code==='KeyC'||e.code==='KeyV')) {
        if(!transfer(e.code==='KeyC'?'copy':'paste'))return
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
  },[board,drawing,transfer,autoWidth])
  return {message,transfer,hasStyle:!!copied,autoWidth,widthMode}
}
