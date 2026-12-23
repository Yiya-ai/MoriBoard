import { useEffect, useRef, useState } from 'react'
import type { PlaitBoard, Point } from '@plait/core'
import { FreehandGenerator } from '../packages/drawnix/src/plugins/freehand/freehand.generator'
import { FreehandSmoother } from '../packages/drawnix/src/plugins/freehand/smoother'
import { FreehandShape, type Freehand } from '../packages/drawnix/src/plugins/freehand/type'
import { defaults, readDynamics, saveDynamics, type BrushDynamics } from '../packages/drawnix/src/plugins/freehand/dynamics'
import { DEFAULT_FREEHAND_PRESETS, type FreehandDrawOptions } from '../packages/drawnix/src/plugins/freehand/presets'
import './brush.css'

export function useBrushMode() {
  const [classic,setClassic] = useState(()=>localStorage.getItem('mori-brush-engine')==='classic')
  const [variable, setVariable] = useState(() => localStorage.getItem('mori-brush-pressure') !== 'constant')
  const [fill, setFill] = useState(() => localStorage.getItem('mori-brush-fill') || 'transparent')
  return {
    variable, fill, classic, setClassic,
    pressure(enabled: boolean) {
      localStorage.setItem('mori-brush-pressure', enabled ? 'variable' : 'constant')
      setVariable(enabled)
    },
    background(color: string) {
      localStorage.setItem('mori-brush-fill', color)
      setFill(color)
    },
  }
}

type Props = {
  board: PlaitBoard
  preset: FreehandDrawOptions
  index: number
  width: (value: number) => void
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

function Preview({board,preset,classic,variable,fill,dynamics,opacity}:{
  board: PlaitBoard; preset: FreehandDrawOptions; classic: boolean; variable: boolean
  fill: string; dynamics: BrushDynamics; opacity: number
}) {
  const ref = useRef<SVGSVGElement>(null)
  useEffect(()=>{
    const smoother = new FreehandSmoother({smoothing:dynamics.streamline, pressureSensitivity:0.6, pen: navigator.maxTouchPoints > 0})
    const points: Point[] = []
    const pressures: number[] = []
    for (let i=0; i<=64; i++) {
      const t = i/64
      const p = 0.12 + 0.8*Math.sin(t*Math.PI)
      const point: Point = [12 + 190*t, 30 + 14*Math.sin(t*3.9*Math.PI) + Math.sin(i*2)*1.4]
      const sample = classic ? smoother.process(point, {timestamp:i*9,pressure:variable?p:undefined}) : point
      if (sample) { points.push(sample); pressures.push(p) }
    }
    const example: Freehand = {
      id:'brush-sample', type:'freehand', shape:FreehandShape.feltTipPen,
      points, pressures: variable ? pressures : undefined, ...preset, fill,
      moriBrush: classic ? 'classic' : undefined, moriPressure: variable ? undefined : 'constant',
      moriDynamics: dynamics,
    }
    const g = new FreehandGenerator(board).draw(example)
    // The sample is decorative and must never be counted as a canvas element.
    g.querySelectorAll('[data-pen-stroke]').forEach(path=>path.removeAttribute('data-pen-stroke'))
    ref.current?.replaceChildren(g)
  },[board,classic,dynamics,preset,variable,fill])
  return <svg ref={ref} aria-label="笔迹预览" role="img" viewBox="0 0 214 60" style={{opacity:opacity/100}}/>
}

export function BrushSettings({board,preset,index,width,mode,tablet}: Props) {
  const [open,setOpen] = useState(false)
  const {classic,setClassic} = mode
  const [dynamics,setDynamics] = useState(()=>readDynamics(classic,tablet))
  const [opacity,setOpacity] = useState(()=>Number(localStorage.getItem('mori-brush-opacity')??100))
  function choose(value:boolean) {
    localStorage.setItem('mori-brush-engine',value?'classic':'excalidraw')
    setClassic(value)
    setDynamics(readDynamics(value,tablet))
  }
  function adjust(settings:BrushDynamics) {
    setDynamics(settings)
    saveDynamics(classic, settings)
  }
  function alpha(value:number) {
    setOpacity(value)
    localStorage.setItem('mori-brush-opacity',String(value))
  }
  function reset() {
    adjust(defaults(classic,tablet))
    if (index === 0) localStorage.removeItem('mori-explicit-fine-width')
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
      <button type="button" aria-pressed={!classic} onClick={()=>choose(false)}>Excalidraw</button>
      <button type="button" aria-pressed={classic} onClick={()=>choose(true)}>Drawnix 经典</button>
    </div>
    {!tablet && <button type="button" className="brush-expand" aria-expanded={open} onClick={()=>setOpen(!open)}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <path d="M3 7h5m4 0h9M3 17h10m4 0h4"/><circle cx="10" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>
      </svg>画笔设置
      <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m5 8 5 5 5-5"/></svg>
    </button>}
    {(open || tablet) && <div className="brush-controls">
      <div className="brush-preview">
        <Preview board={board} classic={classic} dynamics={dynamics} opacity={opacity} variable={variable} fill={fill} preset={preset}/>
      </div>
      <div className="brush-switches">
        <button type="button" aria-pressed={variable} aria-label="笔触压感" onClick={()=>mode.pressure(!variable)}>
          {variable?'压感开启':'等宽线条'}
        </button>
        {fill!=='transparent' && <button type="button" onClick={()=>mode.background('transparent')}>清除填充</button>}
        <button type="button" onClick={reset} title="恢复当前风格、笔宽、压感、不透明度及透明背景">恢复默认</button>
      </div>
      <Slider label="描边宽度" value={preset.strokeWidth} min={1} max={24} step={0.25} change={value=>{
        if (index === 0) localStorage.setItem('mori-explicit-fine-width','1')
        width(value)
      }}/>
      <Slider label="不透明度" value={opacity} change={alpha}/>
      <Slider label="防抖强度" value={Math.round(dynamics.streamline*100)}
        change={value=>adjust({...dynamics,streamline:value/100})}/>
      {(classic || variable) && <Slider label="平滑度" value={Math.round(dynamics.smoothing*100)}
        change={value=>adjust({...dynamics,smoothing:value/100})}/>}
      {strength && <Slider label="压感强度" value={Math.round(dynamics.thinning*100)}
        change={value=>adjust({...dynamics,thinning:value/100})}/>}
      {classic && variable && <small>{strength?'经典压感仅用于压感笔，鼠标和手指保持等宽。':'经典模式有填充时使用等宽线条。'}</small>}
    </div>}
  </div>
}
