import { preferences } from './profile.ts'
import { useEffect, useRef, useState } from 'react'
import type { PlaitBoard, Point } from '@plait/core'
import { FreehandGenerator } from '../packages/drawnix/src/plugins/freehand/freehand.generator'
import { FreehandSmoother } from '../packages/drawnix/src/plugins/freehand/smoother'
import { FreehandShape, type Freehand } from '../packages/drawnix/src/plugins/freehand/type'
import { defaults, readDynamics, saveDynamics, type BrushDynamics } from '../packages/drawnix/src/plugins/freehand/dynamics'
import { DEFAULT_FREEHAND_PRESETS, type FreehandDrawOptions } from '../packages/drawnix/src/plugins/freehand/presets'
import { isNib, nibDefaults, nibLabel, nibs, readNib, type Nib, type NibSettings } from '../packages/drawnix/src/plugins/freehand/nibs'
import { quickWriting, writingKey } from '../packages/drawnix/src/plugins/freehand/handwriting'
import { hasTouchInput } from '../packages/react-board/src/touch'
import { readTip, tipDefaults, type Tip } from '../packages/drawnix/src/plugins/freehand/tip'
import { PenFavorites } from './PenFavorites'
import type { Favorite } from './penPresets'
import './brush.css'

export function useBrushMode() {
  const [engine,setEngine] = useState(()=>preferences.getItem('mori-brush-engine'))
  const [ink,setInk] = useState(()=>isNib(engine) ? readNib(engine) : undefined)
  function update(changes:Partial<NibSettings>) {
    if (!ink) return
    const next = {...ink,...changes}
    preferences.setItem('mori-nib-'+ink.nib, JSON.stringify(next))
    setInk(next)
  }
  const [variable, setVariable] = useState(() => preferences.getItem('mori-brush-pressure') !== 'constant')
  const [fill, setFill] = useState(() => preferences.getItem('mori-brush-fill') || 'transparent')
  return {
    variable:ink ? ink.variable && ink.pattern==='solid' : variable,
    fill:ink?.fill ?? fill, classic:engine==='classic', ink, update,
    restore(item:Favorite,index:number,applyBase:(preset:FreehandDrawOptions)=>void) {
      const {engine,strokeColor,strokeWidth,fill,opacity,variable,dynamics,pattern,straight,quick,tip}=item
      preferences.setItem('mori-brush-engine',engine)
      preferences.setItem('mori-tip-'+engine,JSON.stringify(tip))
      preferences.setItem(writingKey(engine),quick?'on':'off')
      setEngine(engine)
      if(isNib(engine)){
        const next=readNib(engine)
        next.presets[index]={strokeWidth,strokeColor}
        Object.assign(next,{fill,opacity,variable,dynamics,pattern,straight})
        preferences.setItem('mori-nib-'+engine,JSON.stringify(next))
        setInk(next)
      }else{
        setInk(undefined)
        if(index===0)preferences.setItem('mori-explicit-fine-width','1')
        saveDynamics(engine==='classic',dynamics)
        preferences.setItem('mori-brush-opacity',String(opacity))
        preferences.setItem('mori-brush-pressure',variable?'variable':'constant')
        preferences.setItem('mori-brush-fill',fill)
        setVariable(variable)
        setFill(fill)
        applyBase({strokeColor,strokeWidth})
      }
    },
    choose(value:Nib|'classic'|'excalidraw') {
      preferences.setItem('mori-brush-engine',value)
      setEngine(value)
      setInk(isNib(value) ? readNib(value) : undefined)
    },
    preset(index:number, changes:Partial<FreehandDrawOptions>) {
      if (!ink) return
      if ('strokeColor' in changes && !changes.strokeColor) {
        changes = {...changes,strokeColor:nibDefaults(ink.nib).presets[index].strokeColor}
      }
      update({presets:ink.presets.map((p,i)=>i===index ? {...p,...changes} : p)})
    },
    pressure(enabled: boolean) {
      if (ink) return update({variable:enabled,pattern:'solid'})
      preferences.setItem('mori-brush-pressure', enabled ? 'variable' : 'constant')
      setVariable(enabled)
    },
    background(color: string) {
      if (ink) return update({fill:color})
      preferences.setItem('mori-brush-fill', color)
      setFill(color)
    },
  }
}

type Props = {
  board: PlaitBoard
  preset: FreehandDrawOptions
  index: number
  width: (value: number) => void
  applyBase: (preset:FreehandDrawOptions)=>void
  mode: ReturnType<typeof useBrushMode>
  tablet?: boolean
}

function Slider({label, value, min=0, max=100, step=1, change}:{
  label: string; value: number; min?: number; max?: number; step?: number; change: (value:number)=>void
}) {
  const progress = (value - min) / (max - min) * 100 + '%'
  return <label className="brush-slider">{label}<output>{value}{max === 100 ? '%' : ' px'}</output>
    <input aria-label={label} type="range" min={min} max={max} step={step} value={value}
      style={{'--brush-level':progress} as React.CSSProperties} onChange={e=>change(e.target.valueAsNumber)}/>
  </label>
}

function Preview({board,preset,classic,variable,fill,dynamics,opacity,ink,quick,tip}:{
  tip?:Tip
  quick: boolean
  ink?: NibSettings
  board: PlaitBoard; preset: FreehandDrawOptions; classic: boolean; variable: boolean
  fill: string; dynamics: BrushDynamics; opacity: number
}) {
  const ref = useRef<SVGSVGElement>(null)
  useEffect(()=>{
    const smoother = new FreehandSmoother({smoothing:dynamics.streamline, pressureSensitivity:0.6, pen: hasTouchInput()})
    const points: Point[] = []
    const pressures: number[] = []
    for (let i=0; i<=64; i++) {
      const t = i/64
      const p = 0.26 + 0.64*Math.sin(t*Math.PI)
      const point: Point = [12 + 190*t, ink?.straight ? 38-16*t : 30 + 14*Math.sin(t*3.9*Math.PI) + Math.sin(i*2)*0.4]
      const sample = classic ? smoother.process(point, {timestamp:i*9,pressure:variable?p:undefined}) : point
      if (sample) { points.push(sample); pressures.push(p) }
    }
    const example: Freehand = {
      id:'brush-sample', type:'freehand', shape:FreehandShape.feltTipPen,
      points, pressures: variable ? pressures : undefined, ...preset, fill,
      moriBrush: classic ? 'classic' : undefined, moriPressure: variable ? undefined : 'constant',
      moriTip:tip, moriDynamics: dynamics, moriInkVersion:quick ? 2 : 1, moriAdaptiveInk:quick || undefined, moriNib:ink?.nib,
      moriPattern:ink?.pattern==='solid' ? undefined : ink?.pattern,
    }
    const g = new FreehandGenerator(board).draw(example)
    // The sample is decorative and must never be counted as a canvas element.
    g.querySelectorAll('[data-pen-stroke]').forEach(path=>path.removeAttribute('data-pen-stroke'))
    ref.current?.replaceChildren(g)
  },[board,classic,dynamics,preset,variable,fill,ink,quick,tip])
  return <svg ref={ref} aria-label="笔迹预览" role="img" viewBox="0 0 214 60" style={{opacity:opacity/100}}/>
}

export const nibIcons: Record<Nib,string> = {
  ballpoint:'M8 3h8v12l-4 6-4-6ZM8 14h8M12 19v3',
  fountain:'M8 3h8l3 9-7 10-7-10ZM12 21v-8M12 13a1.5 1.5 0 1 0 0-3 1.5 1.5 0 1 0 0 3Z',
  brush:'M9 2h6v6H9zM9 8c-8 10 3 14 7 14-4-4 6-7-1-14ZM9 5h6',
  pencil:'M7 3h10v11l-5 8-5-8ZM7 14l2.5-2 2.5 2 2.5-2 2.5 2M12 3v11M10 19h4',
  marker:'M6 3h12v10H6zM8 13v8l8-3v-5M8 17l8-3',
  highlighter:'M5 2h14v9l-3 4H8l-3-4ZM8 15v4h8v-4M4 22h16M5 10h14',
}

export function BrushSettings({board,preset,index,width,mode,tablet,applyBase}: Props) {
  const [open,setOpen] = useState(false)
  const {classic,ink} = mode
  const engine = ink?.nib ?? (classic ? 'classic' : 'excalidraw')
  const [tips,setTips] = useState<Record<string,Tip>>({})
  const customTip = tips[engine] ?? readTip(engine)
  const tip = customTip ?? tipDefaults(engine)
  function adjustTip(next:Tip) {
    preferences.setItem('mori-tip-'+engine,JSON.stringify(next))
    setTips(current=>({...current,[engine]:next}))
  }
  const [quickOptions,setPreferences] = useState<Record<string,boolean>>({})
  const quick = quickOptions[engine] ?? quickWriting(engine)
  function setQuick(enabled:boolean) {
    preferences.setItem(writingKey(engine),enabled?'on':'off')
    setPreferences(current=>({...current,[engine]:enabled}))
  }
  const [original,setDynamics] = useState(()=>readDynamics(classic,tablet))
  const [alphaValue,setOpacity] = useState(()=>Number(preferences.getItem('mori-brush-opacity')??100))
  const dynamics = ink?.dynamics ?? original
  const opacity = ink?.opacity ?? alphaValue
  function choose(value:boolean) {
    mode.choose(value?'classic':'excalidraw')
    setDynamics(readDynamics(value,tablet))
  }
  function adjust(settings:BrushDynamics) {
    if (ink) return mode.update({dynamics:settings})
    setDynamics(settings)
    saveDynamics(classic, settings)
  }
  function alpha(value:number) {
    if (ink) return mode.update({opacity:value})
    setOpacity(value)
    preferences.setItem('mori-brush-opacity',String(value))
  }
  function restore(item:Favorite) {
    mode.restore(item,index,applyBase)
    setPreferences(current=>({...current,[item.engine]:item.quick}))
    setTips(current=>({...current,[item.engine]:item.tip}))
    if(!isNib(item.engine)){
      setDynamics(item.dynamics)
      setOpacity(item.opacity)
    }
  }
  function reset() {
    setQuick(true)
    adjustTip(tipDefaults(engine))
    if (ink) return mode.update(nibDefaults(ink.nib))
    adjust(defaults(classic,tablet))
    if (index === 0) preferences.removeItem('mori-explicit-fine-width')
    mode.pressure(true)
    mode.background('transparent')
    alpha(100)
    width(DEFAULT_FREEHAND_PRESETS[index]?.strokeWidth ?? 2)
  }
  const {variable,fill} = mode
  const strength = variable && (!classic || fill==='transparent')
  return <div className={'brush-settings'+(open?' is-open':'')} onKeyDown={e=>{
    if(e.key==='Escape' && open){e.stopPropagation();setOpen(false)}
    if(e.target instanceof HTMLInputElement) e.stopPropagation()
  }}>
    <div className="brush-engine" role="group" aria-label="笔触风格">
      <button type="button" aria-pressed={!classic && !ink} onClick={()=>choose(false)}>Excalidraw</button>
      <button type="button" aria-pressed={classic} onClick={()=>choose(true)}>Drawnix 经典</button>
    </div>
    {!tablet && <button type="button" aria-label="画笔设置" className="brush-expand" aria-expanded={open} onClick={()=>setOpen(!open)}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <path d="M3 7h5m4 0h9M3 17h10m4 0h4"/><circle cx="10" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>
      </svg>画笔设置{ink && <span>{nibLabel(ink.nib)}</span>}
      <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m5 8 5 5 5-5"/></svg>
    </button>}
    {(open || tablet) && <div className="brush-controls">
      <div className="nib-list" role="group" aria-label="笔型">
        {nibs.map(nib=><button type="button" key={nib} aria-pressed={ink?.nib===nib} onClick={()=>mode.choose(nib)}>
          <svg aria-hidden="true" viewBox="0 0 24 24"><path d={nibIcons[nib]}/></svg>{nibLabel(nib)}
        </button>)}
      </div>
      {ink?.nib==='ballpoint' && <div className="nib-list line-types" role="group" aria-label="笔迹线型">
        {(['solid','dashed','dotted'] as const).map((pattern,i)=>
          <button key={pattern} type="button" aria-pressed={ink.pattern===pattern} onClick={()=>mode.update({pattern})}>
            <svg aria-hidden="true" viewBox="0 0 24 12"><path d="M2 6H22" strokeDasharray={['none','5 3','0.1 4'][i]}/></svg>
            {['实线','虚线','点线'][i]}
          </button>)}
      </div>}
      {ink?.nib==='highlighter' && <button type="button" aria-label="直线标记" className="straight-highlight" aria-pressed={ink.straight}
        onClick={()=>mode.update({straight:!ink.straight})}>直线标记<span>{ink.straight?'开':'关'}</span></button>}
      <div className="brush-preview">
        <Preview tip={strength && (quick || customTip) ? tip : undefined} quick={quick && (tablet || hasTouchInput())} board={board} classic={classic} dynamics={dynamics} opacity={opacity} variable={variable} fill={fill} preset={preset} ink={ink}/>
      </div>
      <PenFavorites apply={restore} style={{
        engine,tip,dynamics,opacity,quick,fill,variable,strokeWidth:preset.strokeWidth,strokeColor:preset.strokeColor,
        pattern:ink?.pattern??'solid',straight:!!ink?.straight,
      }}/>
      <button className="straight-highlight" type="button" aria-label="中文快写" aria-pressed={quick}
        title="触控笔书写时稳定笔迹并优化起收笔，关闭可恢复原笔触" onClick={()=>setQuick(!quick)}>
        中文快写<span>{quick?'开':'关'}</span>
      </button>
      <div className="brush-switches">
        <button type="button" aria-pressed={variable} aria-label="笔触压感" onClick={()=>mode.pressure(!variable)}>
          {variable?'压感开启':ink && ink.pattern!=='solid'?'切为压感实线':'等宽线条'}
        </button>
        {fill!=='transparent' && <button type="button" onClick={()=>mode.background('transparent')}>清除填充</button>}
        <button type="button" onClick={reset} title="恢复当前风格、笔宽、压感、不透明度及透明背景">恢复默认</button>
      </div>
      <div className="steady-levels" role="group" aria-label="防抖档位">
        <span>防抖</span>
        {[20,45,75].map((value,i)=><button type="button" key={value}
          aria-pressed={Math.round(dynamics.streamline*100)===value}
          onClick={()=>adjust({...dynamics,streamline:value/100})}>{['低','中','高'][i]}</button>)}
      </div>
      <div className="pen-adjustments">
      <Slider label="描边宽度" value={preset.strokeWidth} min={1} max={24} step={0.25} change={value=>{
        if (ink) return mode.preset(index,{strokeWidth:value})
        if (index === 0) preferences.setItem('mori-explicit-fine-width','1')
        width(value)
      }}/>
      <Slider label="不透明度" value={opacity} change={alpha}/>
      <Slider label="防抖强度" value={Math.round(dynamics.streamline*100)}
        change={value=>adjust({...dynamics,streamline:value/100})}/>
      {(ink || classic || variable) && <Slider label="平滑度" value={Math.round(dynamics.smoothing*100)}
        change={value=>adjust({...dynamics,smoothing:value/100})}/>}
      {strength && <Slider label="压感强度" value={Math.round(dynamics.thinning*100)}
        change={value=>adjust({...dynamics,thinning:value/100})}/>}
      {strength && <>
        <Slider label="压感灵敏度" value={Math.round(tip.sensitivity*100)} change={v=>adjustTip({...tip,sensitivity:v/100})}/>
        <Slider label="起笔长度" value={Math.round(tip.start*100)} change={v=>adjustTip({...tip,start:v/100})}/>
        <Slider label="收笔长度" value={Math.round(tip.end*100)} change={v=>adjustTip({...tip,end:v/100})}/>
        <Slider label="笔锋锐度" value={Math.round(tip.sharpness*100)} change={v=>adjustTip({...tip,sharpness:v/100})}/>
      </>}
      </div>
      {!variable && <small>打开压感可调节笔锋和起收笔，等宽模式保留原有设置。</small>}
      {classic && variable && <small>{strength?'经典压感仅用于压感笔，鼠标和手指保持等宽。':'经典模式有填充时使用等宽线条。'}</small>}
    </div>}
  </div>
}
