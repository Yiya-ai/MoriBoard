import { useEffect, useState } from 'react'
import { PlaitBoard, getViewportOrigination, getSelectedElements } from '@plait/core'
import MenuItem from '../packages/drawnix/src/components/menu/menu-item'
import { LockedIcon, UnlockedIcon } from '../packages/drawnix/src/components/toolbar/draw-toolbar/icons'
import { frameToolIcon, EmbedIcon, LassoIcon, drawShapeToolIcon, bucketFillIcon } from '../packages/excalidraw/ui/SceneIcons'
import { GestureOverlay, startGesture } from './GestureTools'
import { installFrames, FrameLayer, startFrame, canWrapSelection, wrapSelection } from './Frames'
import { installLocks, setLock, toggleSelectionLock } from './objectLocks'
import { Embeds, openEmbed } from './Embeds'
import { installFrameClipboard } from './frameClipboard'
import {corners,visibleAt} from './frameGeometry'
import './sceneTools.css'

type Props={board:PlaitBoard}

export function installSceneTools(board:PlaitBoard){
  installFrames(board)
  installFrameClipboard(board)
  installLocks(board)
}

export function SceneMenu({board,laser,groupedSelection}:Props & {laser?:React.ReactNode;groupedSelection:boolean}){
  if(PlaitBoard.isReadonly(board))return null
  const locked=board.children.filter(e=>e.locked)
  const selected=getSelectedElements(board)
  return <>
    <MenuItem icon={frameToolIcon} aria-label="容器画框" shortcut="F" onSelect={()=>startFrame(board)}>容器画框</MenuItem>
    {canWrapSelection(board) && <MenuItem icon={frameToolIcon} onSelect={()=>wrapSelection(board)}>选区创建画框</MenuItem>}
    <MenuItem icon={EmbedIcon} onSelect={()=>openEmbed(board)}>嵌入网页</MenuItem>
    <MenuItem icon={drawShapeToolIcon} aria-label="手绘转形状" shortcut="Shift X" onSelect={()=>startGesture(board,'shape')}>手绘转形状</MenuItem>
    {laser}
    <MenuItem icon={bucketFillIcon} aria-label="油漆桶填充" shortcut="B" onSelect={()=>startGesture(board,'bucket')}>油漆桶填充</MenuItem>
    {!groupedSelection && <MenuItem icon={LassoIcon} onSelect={()=>startGesture(board,'lasso')}>套索选择</MenuItem>}
    {!!selected.length && <MenuItem icon={LockedIcon} aria-label="锁定所选" shortcut="Ctrl Shift L" onSelect={()=>toggleSelectionLock(board)}>锁定所选</MenuItem>}
    {!!locked.length && <MenuItem icon={UnlockedIcon} onSelect={()=>setLock(board,locked,false)}>全部解锁</MenuItem>}
    <hr/>
  </>
}

export function SceneLayers({board}:Props){
  const [,refresh]=useState(0)
  useEffect(()=>{
    const changed=()=>refresh(n=>n+1)
    const after=board.afterChange
    const notify=()=>{after();changed()}
    board.afterChange=notify
    const key=(e:KeyboardEvent)=>{
      if(e.defaultPrevented || e.repeat || e.isComposing || e.altKey || PlaitBoard.isReadonly(board) ||
        PlaitBoard.hasBeenTextEditing(board) || (e.target as Element)?.closest?.('input,textarea,select,[contenteditable=true]') ||
        document.querySelector('[role=dialog],[aria-modal=true],.frame-create,.mori-laser,.mori-ui .pane,.ex-color-popup'))return
      const k=e.key.toLowerCase()
      if((e.ctrlKey||e.metaKey) && e.shiftKey && k==='l' && getSelectedElements(board).length)toggleSelectionLock(board)
      else if(!e.ctrlKey && !e.metaKey && !e.shiftKey && k==='f')startFrame(board)
      else if(!e.ctrlKey && !e.metaKey && !e.shiftKey && k==='b')startGesture(board,'bucket')
      else if(!e.ctrlKey && !e.metaKey && e.shiftKey && k==='x')startGesture(board,'shape')
      else return
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    window.addEventListener('keydown',key,true)
    return ()=>{
      if(board.afterChange===notify)board.afterChange=after
      window.removeEventListener('keydown',key,true)
    }
  },[board])
  const [x,y]=getViewportOrigination(board)??[0,0]
  const z=board.viewport.zoom
  return <>
    <GestureOverlay board={board}/>
    <FrameLayer board={board}/>
    <Embeds board={board}/>
    {!PlaitBoard.isReadonly(board) && board.children.filter(e=>e.locked&&e.points?.length).map(e=>{
      const box=board.getRectangle(e)
      if(!box)return null
      const [u,v]=e.points?.length===2&&(e.type==='geometry'||e.type==='image')?
        corners(e)[1]:[box.x+box.width,box.y]
      if(!visibleAt(board,e,[u,v]))return null
      return <button key={e.id} type="button" className="object-lock plait-board-attached"
        style={{left:(u-x)*z,top:(v-y)*z}}
        aria-label="解锁对象" title="解锁对象" onPointerDown={event=>{event.preventDefault();event.stopPropagation()}}
        onClick={()=>setLock(board,[e],false)}>{LockedIcon}</button>
    })}
  </>
}
