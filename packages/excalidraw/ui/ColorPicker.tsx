import { preferences } from '../../../src/profile.ts'
// Adapted from Excalidraw components/ColorPicker/{TopPicks,PickerColorList,
// ShadeList,ColorInput}.tsx, MIT 9743fa54. Plait supplies the selected color.
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/react'
import type { PlaitBoard } from '@plait/core'
import { CLASSIC_COLORS, NO_COLOR } from '../../drawnix/src/constants/color'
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

type Props = { board: PlaitBoard; label: string; pickLabel?:string; background?: boolean; inline?: boolean; color: string; onChange: (color:string)=>void }
const noteColors = [
  ...CLASSIC_COLORS.map(({value})=>value===NO_COLOR?'transparent':value.toLowerCase()),
  '#172554','#4338ca','#6b2144','#0f766e','#854d0e',
  '#ffef62','#bcfa84','#77e8ff','#dfbcff','#ff95ce',
]
const favoritesKey = 'mori:color-favorites:v1'
const tabs = ['基础','笔记','收藏'] as const
const labels: Record<string,string> = {transparent:'透明', white:'白色',gray:'灰色',black:'黑色',bronze:'古铜色',cyan:'青色',blue:'蓝色',violet:'紫色',grape:'葡萄紫',pink:'粉色',green:'绿色',teal:'蓝绿色',yellow:'黄色',orange:'橙色',red:'红色'}
const normalize = (color: string) => {
  const hex = color.trim().replace(/^#/,'').toLowerCase()
  if (/^[a-f0-9]{3}$/.test(hex)) return '#' + hex.split('').map(c => c+c).join('')
  if (/^[a-f0-9]{6}$/.test(hex)) return '#' + hex
}
function readFavorites(): string[] {
  try {
    const saved: unknown = JSON.parse(preferences.getItem(favoritesKey) || '[]')
    if (Array.isArray(saved)) return [...new Set(saved.filter(c=>typeof c==='string' && normalize(c)===c))]
  } catch { /* An unavailable or damaged store should not block color selection. */ }
  return []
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

export function ColorPicker({board,label,pickLabel,background,color,onChange,inline=false}:Props) {
  const palette = background ? DEFAULT_ELEMENT_BACKGROUND_COLOR_PALETTE : DEFAULT_ELEMENT_STROKE_COLOR_PALETTE
  const defaults = background ? DEFAULT_ELEMENT_BACKGROUND_PICKS : DEFAULT_ELEMENT_STROKE_PICKS
  const storage = 'mori:color-picks:'+label
  const [picks, setPicks] = useState<readonly string[]>(()=>{
    try {
      const saved = JSON.parse(preferences.getItem(storage) || 'null')
      if(Array.isArray(saved) && saved.length===defaults.length && new Set(saved).size===saved.length &&
        saved.every(c=>typeof c==='string' && (c==='transparent'||normalize(c)))) return saved
    } catch { /* Browser storage unavailable. */ }
    return defaults
  })
  function save(next:readonly string[]) {
    setPicks(next)
    try {preferences.setItem(storage,JSON.stringify(next))} catch { /* Keep in-memory picks. */ }
  }
  const dnd = useTopPicksDnD<string>({
    enabled:!inline, picks, onPicksChange:save,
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
  const [open,setOpen] = useState(inline)
  const [tab,setTab] = useState<typeof tabs[number]>(inline?'笔记':'基础')
  const [favorites,setFavorites] = useState(readFavorites)
  const [managing,setManaging] = useState(false)
  const [saveError,setSaveError] = useState(false)
  const root = useRef<HTMLFieldSetElement>(null)
  const { refs, floatingStyles } = useFloating({
    open, placement:'right-start', strategy:'fixed', whileElementsMounted:autoUpdate,
    middleware:[offset(22),flip(),shift(({elements})=>{
      const strip=elements.floating.closest('.tablet-brush')?.querySelector('.quick-ink-strip')
      const top=strip ? strip.getBoundingClientRect().bottom+8 : 10
      return {padding:{top,left:10,right:10,bottom:10},crossAxis:true}
    })],
  })
  useEffect(()=>{
    if (!open || inline) return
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
  },[open,inline])
  const current = !color || color==='transparent' ? 'transparent' : color.slice(0,7).toLowerCase()
  const saved = favorites.includes(current)
  function toggleFavorite(value:string) {
    const next = favorites.includes(value) ? favorites.filter(c=>c!==value) : [value,...favorites]
    setFavorites(next)
    if(!next.length) setManaging(false)
    try {
      preferences.setItem(favoritesKey,JSON.stringify(next))
      setSaveError(false)
    } catch { setSaveError(true) }
  }
  const match = getColorNameAndShadeFromColor({palette,color:current})
  const activeShade = match?.shade ?? (background ? DEFAULT_ELEMENT_BACKGROUND_COLOR_INDEX : DEFAULT_ELEMENT_STROKE_COLOR_INDEX)
  const tones = match && palette[match.colorName]
  const custom = open && tab==='基础' ? getMostUsedCustomColors(board.children.map(e=>({strokeColor:e.strokeColor,backgroundColor:e.fill})),background?'elementBackground':'elementStroke',palette) : []
  const extraColors = tab==='笔记'
    ? noteColors.map(c=>!background && !inline && c==='transparent' ? '#1e1e1e' : c)
    : favorites
  function keys(e:KeyboardEvent) {
    if(!open || (inline && e.key==='Escape')) return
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
    const colors = tab==='基础' ? Object.values(palette) : extraColors
    if (idx >= 0) {
      const item = colors[idx]
      if(item && !managing) onChange(typeof item==='string'?item:item[activeShade])
    } else if (tab==='基础' && /^[1-5]$/.test(e.key) && Array.isArray(tones)) onChange(tones[Number(e.key)-1])
    else if(e.key.startsWith('Arrow')) {
      const buttons = Array.from(root.current!.querySelectorAll<HTMLButtonElement>('.ex-color-popup [data-color]'))
      const i = buttons.indexOf(e.target as HTMLButtonElement)
      const delta:Record<string,number>={ArrowDown:5,ArrowUp:-5,ArrowRight:1,ArrowLeft:-1}
      buttons[i<0?0:((i+delta[e.key])%buttons.length+buttons.length)%buttons.length]?.focus()
    } else return
    e.preventDefault()
  }
  function swatch(c:string,name:string,active:boolean,hotkey?:string,index?:number) {
    const remove = managing && index===undefined
    if(remove) name='移除收藏色 '+c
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
      onPointerDown={remove?undefined:e=>index===undefined?dnd.startSourceDrag(e,c):dnd.startPickDrag(e,index,c)}
      onClick={()=>remove?toggleFavorite(c):onChange(c)}>
        <span className="color-picker__button-outline"/>
        {remove?<span aria-hidden className="ex-remove-color">×</span>:hotkey&&<span aria-hidden className="color-picker__button__hotkey-label" style={{color:dark?'#fff':'#000'}}>{hotkey}</span>}
    </button>
  }
  return <fieldset ref={root} className="ex-colors" onKeyDown={keys}>
    <legend>{label}</legend>
    {!inline && <div className="color-picker-container">
      <div ref={dnd.setStripEl} className={'color-picker__top-picks top-picks-dnd'+(drag?' is-dnd-active':'')}>
        {drag && <TopPicksDnDOutline/>}
        {picks.map((c,i)=>swatch(c,(pickLabel||label)+' '+c,c===current,undefined,i))}
      </div>
      <span className="ex-rule"/>
      <button ref={refs.setReference} type="button" title={label+' · 更多颜色'} aria-label={label+'调色板'} aria-expanded={open}
        className={'color-picker-trigger color-picker__button'+(current==='transparent'?' is-transparent':'')}
        style={{'--swatch-color':current} as CSSProperties}
        onPointerDown={e=>dnd.startSourceDrag(e,current)}
        onClick={()=>{
          setManaging(false)
          if(!open && !saveError) setFavorites(readFavorites())
          setOpen(!open)
        }}/>
    </div>}
    {open && <div ref={inline?undefined:refs.setFloating} className="ex-color-popup plait-board-attached" style={inline?undefined:floatingStyles} tabIndex={-1} role={inline?'group':'dialog'} aria-label={label+'调色板'}>
      {!inline && <button type="button" className="ex-close" aria-label="关闭调色板" onClick={()=>setOpen(false)}>
        <svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M6 6l12 12M6 18 18 6"/></svg>
      </button>}
      <div className="ex-palette-tabs" role="group" aria-label="色板">
        {tabs.map(name=><button type="button" key={name} aria-pressed={tab===name}
          onClick={()=>{setTab(name);setManaging(false)}}>{name}</button>)}
      </div>
      {tab==='收藏' && favorites.length>0 && <div className="ex-palette-actions">
        <PickerHeading>{managing?'点按色块移除':'我的颜色'}</PickerHeading>
        <button type="button" onClick={()=>setManaging(!managing)}>{managing?'完成':'管理'}</button>
      </div>}
      {tab==='基础' ? <>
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
      </> : extraColors.length ? <div className="color-picker-content--default">
        {extraColors.map((c,i)=>swatch(c,c==='transparent'?(inline?'恢复默认色':'透明'):tab+'色 '+c,c===current,colorPickerHotkeyBindings[i]))}
      </div> : <p className="ex-empty-colors">选择颜色后点下方的星标，即可在画笔和图形间共用。</p>}
      <div className="ex-palette-actions">
        <PickerHeading>十六进制</PickerHeading>
        <button type="button" aria-label={saved?'取消收藏当前颜色':'收藏当前颜色'} aria-pressed={saved}
          disabled={!normalize(current)} onClick={()=>toggleFavorite(current)}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill={saved?'currentColor':'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
            <path d="m12 2 3 6.4 7 1-5 5 .95 7L12 18l-6 3.4 1-7-5-5 7-1Z"/>
          </svg>
          {saved?'已收藏':'收藏'}
        </button>
      </div>
      {saveError && <div role="status">浏览器无法保存收藏，仅本次可用</div>}
      <ColorInput color={current} onChange={onChange} sample={()=>setSampling(true)}/>
      {!inline && <div className="top-picks-dnd__tip">拖动色块到快捷色栏
        {picks.some((c,i)=>c!==defaults[i])&&<button className="top-picks-dnd__tip-reset" type="button" onClick={()=>save(defaults)}>恢复默认</button>}
      </div>}
      {sampling&&<EyeDropper board={board} onCancel={()=>setSampling(false)} onSelect={onChange}/>}
    </div>}
  </fieldset>
}
