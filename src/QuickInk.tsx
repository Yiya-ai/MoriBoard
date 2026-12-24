import { useEffect, useRef, useState } from 'react'
import type { PlaitBoard } from '@plait/core'
import { ColorPicker } from '../packages/excalidraw/ui/ColorPicker'
import { isNib, nibDefaults, nibs, type Nib } from '../packages/drawnix/src/plugins/freehand/nibs'
import {
  FREEHAND_STROKE_WIDTH_STEP, MAX_FREEHAND_STROKE_WIDTH, MIN_FREEHAND_STROKE_WIDTH,
  type FreehandDrawOptions,
} from '../packages/drawnix/src/plugins/freehand/presets'
import { nibIcons, type useBrushMode } from './brushSettings'
import { FavoriteList } from './PenFavorites'
import { penLabel as label, readFavorites } from './penPresets'
import './QuickInk.css'

type Pen = Nib | 'excalidraw' | 'classic'
type Slots = { pens: Pen[]; colors: string[]; widths: Partial<Record<Pen,number[]>> }
type Selection = { group: keyof Slots; index: number; initialWidths?: number[] }
const storage = 'mori-quick-ink-v1'
const pens: Pen[] = ['excalidraw','classic',...nibs]
const defaults: Slots = {
  pens: ['excalidraw','ballpoint','fountain','highlighter'],
  colors: ['#1e1e1e','#e03131','#1971c2','#2f9e44','#ffdb15'],
  widths: {},
}
const isColor = (color:unknown): color is string => typeof color==='string' && /^#[\da-f]{6}$/i.test(color)
const isWidth = (n:unknown) => typeof n==='number' && n>=MIN_FREEHAND_STROKE_WIDTH &&
  n<=MAX_FREEHAND_STROKE_WIDTH && n % FREEHAND_STROKE_WIDTH_STEP===0

function readSlots(): Slots {
  try {
    const saved = JSON.parse(localStorage.getItem(storage) || 'null')
    if (!saved) return defaults
    const valid = (arr:unknown,len:number) => Array.isArray(arr) && arr.length===len && new Set(arr).size===len
    const widths: Slots['widths'] = {}
    for(const pen of pens) {
      const list = saved.widths?.[pen]
      if (valid(list,3) && list.every(isWidth)) widths[pen] = list
    }
    return {
      pens: valid(saved.pens,4) && saved.pens.every((p:Pen)=>pens.includes(p)) ? saved.pens : defaults.pens,
      colors: valid(saved.colors,5) && saved.colors.every(isColor) ? saved.colors : defaults.colors,
      widths,
    }
  } catch { return defaults }
}

// Replacing a slot with an existing favourite just swaps their positions.
function replace<T>(list:T[],index:number,value:T) {
  const next = list.slice()
  const previous = list.indexOf(value)
  if (previous!==-1) next[previous] = next[index]
  next[index] = value
  return next
}

function PenIcon({pen}:{pen:Pen}) {
  const d = isNib(pen) ? nibIcons[pen] : pen==='classic'
    ? 'M3 17C7 15 12 1 16 4c4 3-9 13-6 15 3 2 8-10 11-6'
    : 'M3 13C7 11 10 4 12 5c2 2-8 13-5 14 3 1 11-15 12-12 2 3-8 12-5 13l7-6'
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21">
    <path d={d} fill="none" stroke="currentColor" strokeWidth={isNib(pen)?1.6:2.2} strokeLinecap="round"
      strokeLinejoin="round" transform={isNib(pen)?'rotate(30 12 12)':undefined}/>
  </svg>
}

type Props = {
  board: PlaitBoard
  mode: ReturnType<typeof useBrushMode>
  current: FreehandDrawOptions
  index: number
  change: (patch:Partial<FreehandDrawOptions>)=>void
  applyBase:(preset:FreehandDrawOptions)=>void
}

export function QuickInk({board,mode,current,index,change,applyBase}:Props) {
  const [favorites]=useState(readFavorites)
  const [showFavorites,show]=useState(false)
  const [slots,setSlots] = useState(readSlots)
  const [editing,edit] = useState<Selection | null>(null)
  const [error,setError] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const active = mode.ink?.nib ?? (mode.classic ? 'classic' : 'excalidraw')
  const color = current.strokeColor?.toLowerCase() || '#1e1e1e'
  const widths = slots.widths[active] ?? (isNib(active)
    ? nibDefaults(active).presets.map(p=>p.strokeWidth) : mode.classic ? [2,6,10] : [1,2,4])
  const open = !!editing || showFavorites
  useEffect(()=>{
    if (!open) return
    const dismiss = (event: PointerEvent) => {
      if(event.target instanceof Element && !root.current?.contains(event.target) &&
        !event.target.closest('.excalidraw-eye-dropper-backdrop')) {edit(null);show(false)}
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key==='Escape' && !document.querySelector('.excalidraw-eye-dropper-backdrop')) {edit(null);show(false)}
    }
    window.addEventListener('pointerdown',dismiss,true)
    document.addEventListener('keydown',escape,true)
    return ()=>{
      window.removeEventListener('pointerdown',dismiss,true)
      document.removeEventListener('keydown',escape,true)
    }
  },[open])

  function save(next: Slots) {
    setSlots(next)
    try {
      localStorage.setItem(storage,JSON.stringify(next))
      setError(false)
    } catch { setError(true) }
  }
  function applyWidth(strokeWidth:number) {
    if (!mode.ink && index===0) localStorage.setItem('mori-explicit-fine-width','1')
    change({strokeWidth})
  }
  function activate(invoke:()=>void) {
    return {
      // Tap after a pen drag can omit click. Use pointerup and retain keyboard clicks.
      onPointerUp:(e:React.PointerEvent<HTMLButtonElement>)=>{if(e.button===0)invoke()},
      onClick:(e:React.MouseEvent<HTMLButtonElement>)=>{if(e.detail===0)invoke()},
    }
  }
  function slot(group:keyof Slots,i:number,title:string,selected:boolean,apply:()=>void) {
    return {
      type:'button' as const, title,
      'aria-label':editing ? '编辑'+title : '快捷'+title,
      'aria-pressed':editing ? editing.group===group && editing.index===i : selected,
      ...activate(()=>{show(false);if(editing)edit({group,index:i,initialWidths:widths});else apply()}),
    }
  }

  return <div ref={root} className="quick-ink">
    <div role="toolbar" aria-label="书写快捷栏" className="quick-ink-strip">
      {slots.pens.map((pen,i)=><button key={i} {...slot('pens',i,'笔型 '+label(pen),pen===active,()=>mode.choose(pen))}>
        <PenIcon pen={pen}/>
      </button>)}
      <i aria-hidden="true"/>
      {slots.colors.map((c,i)=><button key={i} {...slot('colors',i,'颜色 '+c,c===color,()=>change({strokeColor:c}))}>
        <span className="ink-swatch" style={{background:c}}/>
      </button>)}
      <i aria-hidden="true"/>
      {widths.map((n,i)=><button key={i} className="ink-width" {...slot('widths',i,'粗细 '+n+' px',n===current.strokeWidth,()=>applyWidth(n))}>
        <svg aria-hidden="true" width="30" height="16" viewBox="0 0 30 16">
          <path d="M7 8h16" stroke="currentColor" strokeLinecap="round" strokeWidth={Math.min(13,n)}/>
        </svg>
        <small>{n}</small>
      </button>)}
      <i aria-hidden="true"/>
      {!!favorites.length && <button type="button" aria-label="常用笔" title="常用笔" aria-expanded={showFavorites}
        {...activate(()=>{edit(null);show(!showFavorites)})}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
          <path d="m12 3 2.8 5.8 6.4.9-4.6 4.5 1.1 6.3-5.7-3-5.7 3 1.1-6.3-4.6-4.5 6.4-.9Z"/>
        </svg>
      </button>}
      <button aria-label="自定义快捷栏" title="自定义快捷栏" type="button" aria-expanded={!!editing}
        {...activate(()=>{show(false);edit(editing ? null : {group:'pens',index:0})})}>
        <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
          <path d="M4 6h9m4 0h3M4 12h3m4 0h9M4 18h7m4 0h5"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="13" cy="18" r="2"/>
        </svg>
      </button>
    </div>
    {showFavorites && <section aria-label="常用笔预设" className="quick-ink-edit quick-favorites">
      <header><strong>常用笔</strong><button type="button" onClick={()=>show(false)}>关闭</button></header>
      <FavoriteList items={favorites} apply={item=>{mode.restore(item,index,applyBase);show(false)}}/>
    </section>}
    {editing && <section aria-label="编辑书写快捷栏" className="quick-ink-edit">
      <header><strong>自定义快捷栏</strong><button type="button" onClick={()=>edit(null)}>完成</button></header>
      <p>点上方的笔、颜色或粗细进行替换</p>
      {editing.group==='pens' && <div className="ink-choices">
        {pens.map(pen=><button key={pen} type="button" aria-pressed={slots.pens[editing.index]===pen}
          onClick={()=>save({...slots,pens:replace(slots.pens,editing.index,pen)})}>
          <PenIcon pen={pen}/>{label(pen)}
        </button>)}
      </div>}
      {editing.group==='colors' && <ColorPicker board={board} label="快捷笔色" inline color={slots.colors[editing.index]}
        onChange={c=>{
          const value = c==='transparent' ? defaults.colors[editing.index] : c.toLowerCase()
          if(isColor(value))save({...slots,colors:replace(slots.colors,editing.index,value)})
        }}/>}
      {editing.group==='widths' && <label>
        {label(active)} · {widths[editing.index]} px
        <input aria-label="快捷笔宽" type="range" min={MIN_FREEHAND_STROKE_WIDTH} max={MAX_FREEHAND_STROKE_WIDTH}
          step={FREEHAND_STROKE_WIDTH_STEP} value={widths[editing.index]} onChange={e=>
            save({...slots,widths:{...slots.widths,[active]:replace(editing.initialWidths ?? widths,editing.index,e.target.valueAsNumber)}})}/>
      </label>}
      {error && <p role="status">浏览器无法保存更改，仅本次可用</p>}
      <footer><button type="button" onClick={()=>{save(defaults);edit({group:'pens',index:0})}}>重置快捷栏</button></footer>
    </section>}
  </div>
}
