// Adapted from Excalidraw components/ColorPicker/{TopPicks,PickerColorList,
// ShadeList,ColorInput}.tsx, MIT 9743fa54. Plait supplies the selected color.
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/react'
import type { PlaitBoard } from '@plait/core'
import PickerHeading from './PickerHeading'
import {EyeDropper, eyeDropperIcon} from './EyeDropper'
import {getTopPickReorderOffset, TopPicksDnDOutline, useTopPicksDnD} from './topPicksDnD'
import './picker.css'
import {
  DEFAULT_ELEMENT_BACKGROUND_PICKS, DEFAULT_ELEMENT_STROKE_PICKS,
  DEFAULT_ELEMENT_BACKGROUND_COLOR_INDEX, DEFAULT_ELEMENT_STROKE_COLOR_INDEX,
  DEFAULT_ELEMENT_BACKGROUND_COLOR_PALETTE, DEFAULT_ELEMENT_STROKE_COLOR_PALETTE,
  colorPickerHotkeyBindings, getColorNameAndShadeFromColor, getMostUsedCustomColors,
} from './colors'

type Props = { board: PlaitBoard; label: string; pickLabel?:string; background?: boolean; color: string; onChange: (color:string)=>void }
const labels: Record<string,string> = {transparent:'透明', white:'白色',gray:'灰色',black:'黑色',bronze:'古铜色',cyan:'青色',blue:'蓝色',violet:'紫色',grape:'葡萄紫',pink:'粉色',green:'绿色',teal:'蓝绿色',yellow:'黄色',orange:'橙色',red:'红色'}
const normalize = (color: string) => {
  const hex = color.trim().replace(/^#/,'').toLowerCase()
  if (/^[a-f0-9]{3}$/.test(hex)) return '#' + hex.split('').map(c => c+c).join('')
  if (/^[a-f0-9]{6}$/.test(hex)) return '#' + hex
}
function ColorInput({color, onChange, sample}: Pick<Props,'color'|'onChange'> & {sample:()=>void}) {
  const hex = color === 'transparent' ? '' : color.slice(1,7)
  const [value,set] = useState(hex)
  useEffect(()=>set(hex),[hex])
  const invalid = value.length > 0 && !normalize(value)
  const commit = () => {
    const c = normalize(value)
    if (c && c !== color.toLowerCase()) onChange(c)
    else set(hex)
  }
  return <div className="color-picker__input-label">
    <span>#</span>
    <input aria-label="十六进制颜色" aria-invalid={invalid} value={value} spellCheck={false}
      placeholder="RRGGBB" maxLength={7} onFocus={e=>e.target.select()}
      onChange={e=>{
        const next = e.target.value.replace(/^#/, '')
        set(next)
        const c = normalize(next)
        if (c && next.length === 6) onChange(c)
      }}
      onKeyDown={e=>{
        if (e.key==='Enter') { e.preventDefault(); commit(); e.currentTarget.select() }
        if (e.key==='Escape') { set(hex); e.currentTarget.value = hex }
      }} onBlur={()=>{if (value.length !== 6) set(hex)}}/>
    <label className="ex-native-color" title="系统取色器">
      <span style={{background:color}}/>
      <input type="color" value={normalize(color)||'#ffffff'} aria-label="系统取色器" onChange={e=>onChange(e.target.value)}/>
    </label>
    <button className="excalidraw-eye-dropper-trigger" type="button" aria-label="画布取色器" title="画布取色器 · I 或按住 Alt" onClick={sample}>{eyeDropperIcon}</button>
  </div>
}

export function ColorPicker({board,label,pickLabel,background,color,onChange}:Props) {
  const palette = background ? DEFAULT_ELEMENT_BACKGROUND_COLOR_PALETTE : DEFAULT_ELEMENT_STROKE_COLOR_PALETTE
  const defaults = background ? DEFAULT_ELEMENT_BACKGROUND_PICKS : DEFAULT_ELEMENT_STROKE_PICKS
  const storage = 'mori:color-picks:'+label
  const [picks, setPicks] = useState<readonly string[]>(()=>{
    try {
      const saved = JSON.parse(localStorage.getItem(storage) || 'null')
      if(Array.isArray(saved) && saved.length===defaults.length && new Set(saved).size===saved.length &&
        saved.every(c=>typeof c==='string' && (c==='transparent'||normalize(c)))) return saved
    } catch { /* Browser storage unavailable. */ }
    return defaults
  })
  function save(next:readonly string[]) {
    setPicks(next)
    try {localStorage.setItem(storage,JSON.stringify(next))} catch { /* Keep in-memory picks. */ }
  }
  const dnd = useTopPicksDnD<string>({
    enabled:true, picks, onPicksChange:save,
    isSamePick:(a,b)=>(normalize(a)||a)===(normalize(b)||b),
    createGhost:({value,sourceEl})=>{
      const content=sourceEl.ownerDocument.createElement('div')
      content.className='excalidraw-color-dnd-ghost-swatch'
      if(value==='transparent') content.classList.add('is-transparent')
      else content.style.backgroundColor=value
      return {content,rect:sourceEl.getBoundingClientRect()}
    }
  })
  const drag = dnd.dragState
  const [sampling,setSampling] = useState(false)
  const [open,setOpen] = useState(false)
  const root = useRef<HTMLFieldSetElement>(null)
  const { refs, floatingStyles } = useFloating({
    open, placement:'right-start', strategy:'fixed', whileElementsMounted:autoUpdate,
    middleware:[offset(22),flip(),shift({padding:10,crossAxis:true})],
  })
  useEffect(()=>{
    if (!open) return
    const outside=(e:Event)=>{
      if((e.target as Element)?.closest?.('.excalidraw-eye-dropper-backdrop')) return
      if(!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown',outside,true)
    document.addEventListener('focusin',outside,true)
    const popup = root.current?.querySelector<HTMLElement>('.ex-color-popup')
    popup?.focus({preventScroll:true})
    return ()=>{
      document.removeEventListener('pointerdown',outside,true)
      document.removeEventListener('focusin',outside,true)
    }
  },[open])
  const current = !color || color==='transparent' ? 'transparent' : color.slice(0,7).toLowerCase()
  const match = getColorNameAndShadeFromColor({palette,color:current})
  const activeShade = match?.shade ?? (background ? DEFAULT_ELEMENT_BACKGROUND_COLOR_INDEX : DEFAULT_ELEMENT_STROKE_COLOR_INDEX)
  const tones = match && palette[match.colorName]
  const custom = open ? getMostUsedCustomColors(board.children.map(e=>({strokeColor:e.strokeColor,backgroundColor:e.fill})),background?'elementBackground':'elementStroke',palette) : []
  function keys(e:KeyboardEvent) {
    if(!open) return
    e.stopPropagation()
    if(e.key==='Escape') {
      e.preventDefault()
      setOpen(false)
      root.current?.querySelector<HTMLButtonElement>('.color-picker-trigger')?.focus()
      return
    }
    if(e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey) return
    if(e.key==='Alt' || e.key.toLowerCase()==='i') {
      e.preventDefault()
      setSampling(true)
      return
    }
    if(e.altKey) return
    const idx = colorPickerHotkeyBindings.indexOf(e.key.toLowerCase())
    const colors = Object.values(palette)
    if (idx >= 0) {
      const item = colors[idx]
      if(item) onChange(typeof item==='string'?item:item[activeShade])
    } else if (/^[1-5]$/.test(e.key) && Array.isArray(tones)) onChange(tones[Number(e.key)-1])
    else if(e.key.startsWith('Arrow')) {
      const buttons = Array.from(root.current!.querySelectorAll<HTMLButtonElement>('.ex-color-popup [data-color]'))
      const i = buttons.indexOf(e.target as HTMLButtonElement)
      const delta:Record<string,number>={ArrowDown:5,ArrowUp:-5,ArrowRight:1,ArrowLeft:-1}
      buttons[i<0?0:(buttons.length+i+delta[e.key])%buttons.length]?.focus()
    } else return
    e.preventDefault()
  }
  function swatch(c:string,name:string,active:boolean,hotkey?:string,index?:number) {
    const move=index===undefined?0:getTopPickReorderOffset(drag,index)
    const rgb=parseInt((normalize(c)||'#ffffff').slice(1),16)
    const dark=(rgb>>16)*.299+((rgb>>8)&255)*.587+(rgb&255)*.114<145
    const classes=['color-picker__button',c==='transparent'&&'is-transparent',active&&'active',
      index!==undefined&&'top-picks-dnd__pick',
      index!==undefined&&drag?.origin.kind==='pick'&&drag.origin.index===index&&'is-dnd-source',
      drag?.origin.kind==='source'&&drag.overIndex===index&&'is-dnd-target',
      index!==undefined&&drag?.duplicateIndex===index&&'is-dnd-duplicate']
    return <button key={name} type="button" title={name+'  '+c+(hotkey?' · '+hotkey.toUpperCase():'')}
      className={classes.filter(Boolean).join(' ')}
      style={{'--swatch-color':c,transform:move?'translateX('+move+'px)':undefined} as CSSProperties}
      aria-label={name} aria-pressed={active} data-top-pick-index={index} data-color={c}
      onPointerDown={e=>index===undefined?dnd.startSourceDrag(e,c):dnd.startPickDrag(e,index,c)}
      onClick={()=>onChange(c)}>
        <span className="color-picker__button-outline"/>
        {hotkey&&<span aria-hidden className="color-picker__button__hotkey-label" style={{color:dark?'#fff':'#000'}}>{hotkey}</span>}
    </button>
  }
  return <fieldset ref={root} className="ex-colors" onKeyDown={keys}>
    <legend>{label}</legend>
    <div className="color-picker-container">
      <div ref={dnd.setStripEl} className={'color-picker__top-picks top-picks-dnd'+(drag?' is-dnd-active':'')}>
        {drag && <TopPicksDnDOutline/>}
        {picks.map((c,i)=>swatch(c,(pickLabel||label)+' '+c,c===current,undefined,i))}
      </div>
      <span className="ex-rule"/>
      <button ref={refs.setReference} type="button" title={label+' · 更多颜色'} aria-label={label+'调色板'} aria-expanded={open}
        className={'color-picker-trigger color-picker__button'+(current==='transparent'?' is-transparent':'')}
        style={{'--swatch-color':current} as CSSProperties}
        onPointerDown={e=>dnd.startSourceDrag(e,current)}
        onClick={()=>setOpen(!open)}/>
    </div>
    {open && <div ref={refs.setFloating} className="ex-color-popup plait-board-attached" style={floatingStyles} tabIndex={-1} role="dialog" aria-label={label+'调色板'}>
      <button type="button" className="ex-close" aria-label="关闭调色板" onClick={()=>setOpen(false)}>
        <svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M6 6l12 12M6 18 18 6"/></svg>
      </button>
      <PickerHeading>颜色</PickerHeading>
      <div className="color-picker-content--default">
        {Object.entries(palette).map(([key,value],index)=>{
          const c=typeof value==='string'?value:value[activeShade]
          return swatch(c,labels[key],match?.colorName===key,colorPickerHotkeyBindings[index])
        })}
      </div>
      {Array.isArray(tones) && <>
        <PickerHeading>色阶</PickerHeading>
        <div className="color-picker-content--default shades">
          {tones.map((c,i)=>swatch(c,'色阶 '+(i+1),i===match?.shade,String(i+1)))}
        </div>
      </>}
      {!!custom.length && <>
        <PickerHeading>画布颜色</PickerHeading>
        <div className="color-picker-content--default">{custom.map(c=>swatch(c,'画布色 '+c,c===current))}</div>
      </>}
      <PickerHeading>十六进制</PickerHeading>
      <ColorInput color={current} onChange={onChange} sample={()=>setSampling(true)}/>
      <div className="top-picks-dnd__tip">拖动色块到快捷色栏
        {picks.some((c,i)=>c!==defaults[i])&&<button className="top-picks-dnd__tip-reset" type="button" onClick={()=>save(defaults)}>恢复默认</button>}
      </div>
      {sampling&&<EyeDropper board={board} onCancel={()=>setSampling(false)} onSelect={onChange}/>}
    </div>}
  </fieldset>
}
