import { preferences } from './profile.ts'
import { useEffect, useRef, useState } from 'react'
import type { PlaitBoard } from '@plait/core'
import { attachTabletLayer } from '../packages/react-board/src/hooks/use-tablet-input'
import { LaserPointer } from '../packages/drawnix/src/plugins/freehand/laser-pointer/state'
import { Icon } from './icons'
import './laser.css'

const colors = ['#f03e3e', '#f76707', '#fcc419', '#40c057', '#12b886', '#15aabf',
  '#1971c2', '#4263eb', '#7950f2', '#ae3ec9', '#e64980']
const defaults = { color: colors[0], width: 5, duration: 1000, dot: false }
const key = 'mori-laser-settings'
type Settings = typeof defaults
function readSettings(): Settings {
  try {
    const s = JSON.parse(preferences.getItem(key) || '{}')
    return {
      color: /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : defaults.color,
      width: Number.isInteger(s.width) && s.width >= 2 && s.width <= 14 ? s.width : defaults.width,
      duration: [500,1000,2000].includes(s.duration) ? s.duration : defaults.duration,
      dot: s.dot === true,
    }
  } catch {
    return defaults
  }
}

type Sample = { x: number; y: number; time: number; thickness: number }
const ease = (value: number) => 1 - (1 - Math.max(0, value)) ** 2

// Adapted from Excalidraw 9743fa54 laserTrails.ts and animatedTrail.ts (MIT).
// Each lift ends a subpath. Previous tails still fade while the next one starts.
function outline(points: Sample[], now: number, settings: Settings) {
  const pen = new LaserPointer({
    size: settings.width / 2, streamline: .4, simplify: 0,
    sizeMapping: ({ currentIndex, totalLength }) => {
      const sample = points[currentIndex]
      const age = 1 - (now - sample.time) / settings.duration
      const length = 1 - (totalLength - currentIndex - 1) / 50
      return sample.thickness * Math.min(ease(age), ease(length))
    },
  })
  for (const p of points) pen.addPoint([p.x, p.y, 1])
  const edges = pen.getStrokeOutline()
  return edges.length ? 'M' + edges.map(([x,y]) => x.toFixed(2) + ',' + y.toFixed(2)).join('L') + 'Z' : ''
}

function animate(board: PlaitBoard, svg: SVGSVGElement, settings: Settings) {
  const path = svg.querySelector('path')!
  const dot = svg.querySelector('circle')!
  let trails: Sample[][] = []
  let owner: PointerEvent | undefined
  let head: Sample | undefined
  let frame = 0
  const radius = settings.width / 2 + 1.5
  function draw() {
    frame = 0
    const now = performance.now()
    const cutoff = now - settings.duration
    trails = trails.filter(points => points[points.length-1].time > cutoff)
    let d = ''
    for (const points of trails) {
      while (points[0].time <= cutoff) points.shift()
      d += outline(points, now, settings)
    }
    if (d) path.setAttribute('d', d)
    else path.removeAttribute('d')
    if (!owner && head) {
      const fade = ease(1 - (now - head.time) / Math.min(settings.duration, 420))
      dot.setAttribute('r', String(radius * fade))
      if (!fade) head = undefined
    }
    if (trails.length || (!owner && head)) frame = requestAnimationFrame(draw)
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(draw)
  }
  function sample(e: PointerEvent, now: number) {
    const x = e.clientX, y = e.clientY
    const dx = x - (head?.x ?? x), dy = y - (head?.y ?? y)
    const distance = Math.hypot(dx, dy)
    if (head && !distance) return
    const elapsed = head ? Math.max(1, now - head.time) : 1
    const speed = Math.min(1, distance / elapsed / 3)
    const thickness = (head?.thickness ?? 1) * .7 + (1 - speed * .42) * .3
    const next = { x, y, time: now, thickness }
    if (!settings.dot) {
      if (!head || !trails.length || now - head.time >= settings.duration) trails.push([])
      const tail = trails[trails.length - 1]
      // Bridge sparse samples to keep the streamlined ribbon attached to the tip.
      if (head && tail.length) {
        const steps = Math.min(50, Math.ceil(distance / 6))
        for (let i = 1; i < steps; i++) {
          const t = i / steps
          tail.push({ x: head.x + dx*t, y: head.y + dy*t, time: head.time + elapsed*t, thickness })
        }
      }
      tail.push(next)
      if (tail.length > 50) tail.splice(0, tail.length - 50)
      schedule()
    }
    head = next
    dot.setAttribute('cx', String(x))
    dot.setAttribute('cy', String(y))
    dot.setAttribute('r', String(radius))
  }
  function move(e: PointerEvent) {
    if (owner?.pointerId !== e.pointerId) return
    const now = performance.now()
    let samples: PointerEvent[] = []
    try { samples = e.getCoalescedEvents?.() ?? [] } catch { /* use parent event */ }
    for (const p of samples) sample(p, now - Math.max(0, e.timeStamp - p.timeStamp))
    sample(e, now)
  }
  function end(e: PointerEvent) {
    if (owner?.pointerId !== e.pointerId) return
    if (e.type === 'pointerup') move(e)
    owner = undefined
    if (head) head = { ...head, time: performance.now() }
    schedule()
  }
  svg.onpointerdown = e => {
    if (e.button !== 0 || (owner && e.pointerType !== 'pen')) return
    e.preventDefault()
    owner = e
    head = undefined
    try { svg.setPointerCapture(e.pointerId) } catch { /* window events cover missing capture */ }
    sample(e, performance.now())
  }
  svg.onlostpointercapture = end
  window.addEventListener('pointermove', move, true)
  window.addEventListener('pointerup', end, true)
  window.addEventListener('pointercancel', end, true)
  function clear() {
    owner = head = undefined
    trails = []
    cancelAnimationFrame(frame)
    frame = 0
    path.removeAttribute('d')
    dot.setAttribute('r', '0')
  }
  const detach = attachTabletLayer(board,svg,clear)
  window.addEventListener('blur', clear)
  return () => {
    detach()
    clear()
    window.removeEventListener('blur', clear)
    window.removeEventListener('pointermove', move, true)
    window.removeEventListener('pointerup', end, true)
    window.removeEventListener('pointercancel', end, true)
    svg.onpointerdown = svg.onlostpointercapture = null
  }
}

export function Laser({ board, close }: { board: PlaitBoard; close: () => void }) {
  const surface = useRef<SVGSVGElement>(null)
  const [open, setOpen] = useState(false)
  const [settings, set] = useState(readSettings)
  useEffect(() => animate(board,surface.current!,settings), [board,settings])
  function update(patch: Partial<Settings>) {
    const next = { ...settings, ...patch }
    set(next)
    try { preferences.setItem(key, JSON.stringify(next)) } catch { /* session only */ }
  }
  return <div className="mori-laser plait-board-attached">
    <svg ref={surface} aria-label="激光笔演示区" onPointerDown={() => setOpen(false)}
      style={{ fill: settings.color, filter: 'drop-shadow(0 0 3px ' + settings.color + '77)' }}>
      <path/><circle r="0"/>
    </svg>
    <div className="laser-bar">
      <button type="button" aria-expanded={open} aria-label="激光笔设置" onClick={() => setOpen(!open)}>
        <span style={{ color: settings.color }}><Icon name="laser"/></span>激光笔
        <i style={{ background: settings.color }}/>
      </button>
      <button type="button" onClick={close} aria-label="退出激光笔"><Icon name="close" size={16}/></button>
      {open && <section aria-label="激光笔选项">
        <div className="laser-row">
          {['拖尾','光点'].map((label, i) => <button type="button" key={label} aria-pressed={settings.dot === !!i}
            onClick={() => update({dot: !!i})}>{label}</button>)}
          <button type="button" onClick={() => update(defaults)}>恢复默认</button>
        </div>
        <div className="laser-colors">
          {colors.map(color => <button type="button" key={color} aria-label={'激光颜色 '+color}
            aria-pressed={settings.color === color} onClick={() => update({color})}><i style={{background:color}}/></button>)}
          <label title="自选激光颜色"><input type="color" aria-label="自选激光颜色" value={settings.color}
            onChange={e => update({color:e.target.value})}/></label>
        </div>
        <label className="laser-width">宽度<input type="range" min={2} max={14} value={settings.width}
          aria-label="激光宽度" onChange={e => update({width:e.target.valueAsNumber})}/><output>{settings.width} px</output></label>
        {!settings.dot && <div className="laser-row" role="group" aria-label="激光消退时长">
          {[500,1000,2000].map(duration => <button type="button" key={duration} aria-pressed={settings.duration===duration}
            onClick={() => update({duration})}>{duration/1000} 秒</button>)}
        </div>}
      </section>}
    </div>
  </div>
}
