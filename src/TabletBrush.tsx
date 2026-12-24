import { useEffect, useState } from 'react'
import type { PlaitBoard } from '@plait/core'
import { ColorPicker } from '../packages/excalidraw/ui/ColorPicker'
import { Island } from '../packages/excalidraw/ui/Island'
import { BrushSettings, useBrushMode } from './brushSettings'
import { QuickInk } from './QuickInk'
import { EraseScope } from './EraserOptions'
import { DEFAULT_FREEHAND_PRESETS, writingPreset, type FreehandDrawOptions } from '../packages/drawnix/src/plugins/freehand/presets'

type Props = {
  board: PlaitBoard
  presets: FreehandDrawOptions[]
  erasing: boolean
  chooseTool: (erase:boolean)=>void
  index: number
  select: (index:number)=>void
  change: (patch:Partial<FreehandDrawOptions>)=>void
}

export function TabletBrush({board,presets,index,select,change,erasing,chooseTool}:Props) {
  const [expanded,setExpanded] = useState<false | 'brush' | 'favorites'>(false)
  const mode = useBrushMode()
  const {variable,fill} = mode
  const pens = mode.ink?.presets ?? presets.map((p,i)=>writingPreset(p,i,mode.classic))
  const current = pens[index] || DEFAULT_FREEHAND_PRESETS[0]
  function resume(){if(erasing)chooseTool(false)}
  function apply(patch:Partial<FreehandDrawOptions>) {
    if (mode.ink) return mode.preset(index,patch)
    change(patch)
  }
  useEffect(()=>{
    if (!expanded) return
    if(expanded==='favorites')document.querySelector('.tablet-brush .pen-favorites')?.scrollIntoView({block:'center'})
    function dismiss(e:PointerEvent) {
      if (!(e.target instanceof Element && e.target.closest('.compact-shape-actions,.selected-shape-actions,[data-floating-ui-portal]'))) setExpanded(false)
    }
    function escape(e:KeyboardEvent) {
      if (e.key==='Escape') setExpanded(false)
    }
    document.addEventListener('pointerdown',dismiss,true)
    document.addEventListener('keydown',escape,true)
    return ()=>{
      document.removeEventListener('pointerdown',dismiss,true)
      document.removeEventListener('keydown',escape,true)
    }
  },[expanded])
  return <aside className="ex-properties tablet-properties tablet-brush plait-board-attached" aria-label="画笔属性">
    <QuickInk board={board} mode={mode} current={current} index={index} change={apply} applyBase={change}
      erasing={erasing} resume={resume} settings={favorites=>{resume();setExpanded(favorites ? 'favorites' : 'brush')}}/>
    <div className="compact-shape-actions" role="toolbar" aria-label="画笔快捷属性" aria-orientation="vertical">
      <div className="compact-stroke" onClick={()=>setExpanded(false)}>
        <ColorPicker board={board} label="描边" color={current.strokeColor || '#1e1e1e'}
          onChange={strokeColor=>{resume();apply({strokeColor})}}/>
      </div>
      <div className="compact-fill" onClick={()=>setExpanded(false)}>
        <ColorPicker board={board} label="背景" background color={fill}
          onChange={color=>{resume();mode.background(color)}}/>
      </div>
      <button type="button" className="compact-action-button" aria-label="压感" aria-pressed={variable}
        title={variable?'压感笔触，轻点切换等宽':'等宽笔触，轻点开启压感'}
        onClick={()=>{resume();mode.pressure(!variable)}}>
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          {variable?<path fill="currentColor" d="M2 18C4 11 8 5 12 9S18 15 22 5C21 15 17 20 12 15S7 10 2 18Z"/>:
            <path d="M3 17C11 -3 13 27 21 6" stroke="currentColor" fill="none" strokeLinecap="round" strokeWidth="2.5"/>}
        </svg>
      </button>
      <button type="button" className="compact-action-button" aria-label="画笔设置" aria-expanded={!!expanded}
        onClick={()=>{resume();setExpanded(expanded ? false : 'brush')}}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <path d="M4 6h8M16 6h4M4 12h2M10 12h10M4 18h11M19 18h1"/><circle cx="14" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>
        </svg>
      </button>
    </div>
    <EraseScope tablet erasing={erasing} activate={()=>chooseTool(true)}/>
    {expanded && <Island className="selected-shape-actions">
      <strong>笔触风格</strong>
      <button type="button" className="ex-close" aria-label="关闭画笔设置" onClick={()=>setExpanded(false)}>×</button>
      <div className="brush-presets">{pens.map((preset,i)=>
        <button key={i} type="button" aria-pressed={i===index} aria-label={'画笔预设 '+(i+1)} onClick={()=>select(i)}>
          <span style={{background:preset.strokeColor}}/>{preset.strokeWidth} px
        </button>)}</div>
      <BrushSettings board={board} tablet preset={current} index={index} applyBase={change} mode={mode}
        width={strokeWidth=>change({strokeWidth})}/>
    </Island>}
  </aside>
}
