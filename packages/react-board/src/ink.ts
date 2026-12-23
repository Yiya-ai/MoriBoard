import { PlaitBoard, type PlaitElement } from '@plait/core'
import { generateShape, generator, generateRoughOptions, type ExcalidrawElement } from '../../excalidraw/shapes'
import type { Drawable, RoughPoint as Point } from '../../excalidraw/sloppy'
import { seedOf } from '../../excalidraw/seed'

export type Ink = 'clean' | 'ink' | 'sketch'
export type Texture = 'solid' | 'hachure' | 'cross-hatch'
export type Corner = 'native' | 'square' | 'round'
export type Appearance = { moriInk?: Ink; moriFill?: Texture; moriCorner?: Corner }
export const inkOf = (e: Appearance | PlaitElement): Ink =>
  e.moriInk === 'ink' || e.moriInk === 'sketch' ? e.moriInk : 'clean'
export const textureOf = (e: Appearance | PlaitElement): Texture =>
  e.moriFill === 'hachure' || e.moriFill === 'cross-hatch' ? e.moriFill : 'solid'
export const cornerOf = (e: Appearance | PlaitElement): Corner =>
  e.moriCorner === 'round' || e.moriCorner === 'square' ? e.moriCorner : 'native'
export const canInk = (e: PlaitElement) =>
  ['mind', 'mindmap', 'arrow-line', 'vector-line', 'geometry'].includes(e.type ?? '') &&
  !e.moriFrame && !e.moriEmbed && e.shape !== 'text'
const ns = 'http://www.w3.org/2000/svg'

// Restore the centerline of a Plait curve before sampling. Its zero-roughness
// renderer includes a second pass even for perfectly straight edges.
function centerline(d: string) {
  const seen = new Set<string>()
  return d
    .trim()
    .split(/(?=M)/)
    .map((segment) => {
      const nums = segment.match(/-?(?:\d*\.?\d+)(?:e[-+]?\d+)?/gi)?.map(Number) ?? []
      if (nums.length < 4) return segment
      const [x, y] = nums
      const ex = nums[nums.length - 2],
        ey = nums[nums.length - 1]
      if (segment[0] === 'M' && (ex !== x || ey !== y)) {
        const key = [x, y, ex, ey].join()
        if (seen.has(key)) return ''
        seen.add(key)
      }
      if (nums.length === 8 && /^M[^A-Za-z]+C[^A-Za-z]+$/.test(segment.trim())) {
        const straight = (a: number, b: number) =>
          Math.abs((a - x) * (ey - y) - (b - y) * (ex - x)) < 0.0001
        if (straight(nums[2], nums[3]) && straight(nums[4], nums[5]))
          return 'M' + x + ' ' + y + 'L' + ex + ' ' + ey
      }
      return segment
    })
    .join(' ')
}

// Translate generated operations once. Plait paths share an absolute coordinate
// system with masks, labels and handles. Never move their parent SVG groups.
function svg(drawing: Drawable, x = 0, y = 0) {
  return generator.toPaths({
    ...drawing,
    sets: drawing.sets.map(set => ({
      ...set,
      ops: set.ops.map(op => ({
        ...op,
        data: op.data.map((n, i) => n + (i % 2 ? y : x)),
      })),
    })),
  })
}

function outline(drawing: Drawable, x: number, y: number) {
  const layers = svg(drawing, x, y)
  const stroke = layers.pop()
  if (!stroke?.d || /NaN|Infinity/.test(stroke.d)) return
  return { ...stroke, dash: drawing.options.strokeLineDash, background: layers[0] }
}
type Stroke = ReturnType<typeof outline>

function options(e: PlaitElement, path: SVGPathElement, seed: number): ExcalidrawElement {
  const style = inkOf(e)
  const box = path.getBBox()
  return {
    id: e.id, type: 'line', points: [], roundness: null, seed,
    width: box.width, height: box.height,
    strokeStyle: e.strokeStyle === 'dotted' ? 'dotted' :
      e.strokeStyle === 'dashed' || path.hasAttribute('stroke-dasharray') ? 'dashed' : 'solid',
    strokeWidth: Number(path.getAttribute('stroke-width')) || 1,
    strokeColor: path.getAttribute('stroke') || '#1b1b1f',
    fillStyle: textureOf(e), backgroundColor: 'transparent',
    roughness: style === 'sketch' ? 2 : style === 'ink' ? 1 : 0,
  }
}

// Unbound lines use the original control points. Bound elbow routes depend on
// all nearby nodes, so read the polyline calculated by Plait on this frame.
function connector(e: PlaitElement, path: SVGPathElement, seed: number): Stroke[] {
  const d = path.getAttribute('d')!.trim()
  const routed = e.shape === 'elbow' || e.source?.boundId || e.target?.boundId
  let points: Point[] = e.points ?? []
  if (routed && /^M[-+.\d\s,eE]+(?:L[-+.\d\s,eE]+)+$/.test(d)) {
    points = d.slice(1).split('L').map(pair => {
      const [x,y] = pair.trim().split(/[\s,]+/).map(Number)
      return [x,y]
    })
  }
  if (points.length < 2 || !points.every(p => p.every(Number.isFinite))) return []
  const marker = (m: string) => m === 'arrow' ? 'arrow' : m === 'solid-triangle' ? 'triangle' : null
  const startArrowhead = marker(e.source?.marker), endArrowhead = marker(e.target?.marker)
  const [x,y] = points[0]
  const input = options(e, path, seed)
  input.type = startArrowhead || endArrowhead ? 'arrow' : 'line'
  input.points = points.map(([u,v]) => [u-x,v-y])
  input.startArrowhead = startArrowhead
  input.endArrowhead = endArrowhead
  input.elbowed = e.shape === 'elbow' && cornerOf(e) !== 'square'
  input.roundness = e.shape === 'curve' ? {type: 2} : null
  const result = generateShape(input)
  if (!Array.isArray(result) || !result.length) return []
  const parts = [outline(result[0],x,y)]
  let i = 1
  for (const handle of [e.source, e.target]) {
    if (!handle?.marker || handle.marker === 'none') continue
    const kind = marker(handle.marker)
    if (!kind) { parts.push(undefined); continue }
    const cap = result[i++]
    const head = cap && outline(cap,x,y)
    if (kind === 'arrow') {
      const second = result[i++]
      const wing = second && outline(second,x,y)
      if (head && wing) head.d += ' ' + wing.d
    }
    if (head && kind === 'triangle') head.fill = input.strokeColor
    parts.push(head)
  }
  return parts
}

function shape(e: PlaitElement, path: SVGPathElement, seed: number, fill: string | null): Stroke {
  const {x,y,width,height} = path.getBBox()
  const mind = e.type === 'mind' || e.type === 'mindmap'
  const corner = cornerOf(e)
  const input = options(e, path, seed)
  const primitive = ['rectangle','roundRectangle','diamond','decision','process','ellipse','circle'].includes(e.shape)
  const boxed = primitive || (mind && fill)
  if (input.fillStyle !== 'solid' && Math.max(width,height) > 12000) input.fillStyle = 'solid'
  if (boxed && width > 1 && height > 1) {
    const round = corner === 'native' ? mind || e.shape === 'roundRectangle' : corner === 'round'
    input.type = ['diamond','decision'].includes(e.shape) ? 'diamond'
      : ['ellipse','circle'].includes(e.shape) ? 'ellipse' : 'rectangle'
    input.roundness = round && input.type !== 'ellipse' ? {type: input.type === 'diamond' ? 2 : 3} : null
    input.backgroundColor = fill || (input.fillStyle === 'solid' ? 'transparent' : input.strokeColor)
    // Use model bounds to avoid SVG getBBox float rounding on translated nodes.
    let ox = x, oy = y
    if (!mind && e.points?.length === 2) {
      const [[a,b],[c,d]] = e.points
      ox = Math.min(a,c)
      oy = Math.min(b,d)
      input.width = Math.abs(c-a)
      input.height = Math.abs(d-b)
    }
    if (mind && input.backgroundColor === input.strokeColor) {
      input.strokeWidth = 1.5
      // Preserve contrast for white text on dark topic backgrounds.
      input.fillStyle = 'solid'
    }
    const drawing = generateShape(input)
    if (!Array.isArray(drawing)) return outline(drawing,ox,oy)
  }

  // Drawnix-specific symbols and mind-map branches retain their actual contours.
  const line = centerline(path.getAttribute('d')!)
  if (!line.trim()) return
  if (mind && !fill) input.strokeWidth = Math.min(input.strokeWidth,2)
  if (fill) { input.type = 'rectangle'; input.backgroundColor = fill }
  const opts = generateRoughOptions(input, true)
  if (line.length > 1400 && !line.slice(1).includes('M') && !fill) {
    const sampler = document.createElementNS(ns, 'path')
    sampler.setAttribute('d', line)
    const length = sampler.getTotalLength()
    const steps = Math.max(5, Math.min(128, Math.ceil(length / 28)))
    const points = Array.from({ length: steps + 1 }, (_, i): Point => {
      const p = sampler.getPointAtLength((length * i) / steps)
      return [p.x, p.y]
    })
    return outline(generator.curve(points, opts),0,0)
  }
  return outline(generator.path(line, opts),0,0)
}

type Saved = { rendered: string; key: string; undo: () => void }
const cache = new WeakMap<SVGPathElement, Saved>()

function paint(path: SVGPathElement, stroke: Stroke, style: Ink, texture: Texture, key: string, bg?: Element) {
  if (!stroke) return
  const restore: (() => void)[] = []
  const set = (el: Element, name: string, value: string) => {
    const initial = el.getAttribute(name)
    restore.push(() => (initial === null ? el.removeAttribute(name) : el.setAttribute(name, initial)))
    el.setAttribute(name, value)
  }
  set(path,'d',stroke.d)
  set(path,'stroke-width',String(stroke.strokeWidth))
  set(path,'stroke-dasharray',stroke.dash?.join(' ') || 'none')
  set(path,'fill',stroke.fill || 'none')
  set(path,'stroke-linecap','round')
  set(path,'stroke-linejoin','round')
  if (style !== 'clean') set(path,'data-mori-ink',style)
  const layer = stroke.background
  if (layer && bg && layer.fill !== 'none') set(bg,'d',layer.d)
  if (layer && texture !== 'solid' && layer.fill === 'none') {
    if (bg) set(bg,'fill-opacity','0')
    const hatch = document.createElementNS(ns, 'path')
    hatch.setAttribute('d',layer.d)
    hatch.setAttribute('fill','none')
    hatch.setAttribute('stroke',layer.stroke)
    hatch.setAttribute('stroke-width',String(layer.strokeWidth))
    hatch.setAttribute('stroke-linecap','round')
    hatch.setAttribute('pointer-events','none')
    hatch.setAttribute('data-mori-hatch',texture)
    path.before(hatch)
    restore.push(() => hatch.remove())
  }
  cache.set(path,{rendered:stroke.d,key,undo:()=>restore.forEach(action=>action())})
}

// Keep the native DOM for hit testing, selection, connector masks and labels.
// Each routed line and its two caps are redrawn as one unit.
export function refreshInk(board: PlaitBoard) {
  const host = PlaitBoard.getElementHost(board)
  if (!host) return
  const items = new Map(board.children.map((e) => [e.id, e]))
  for (const g of Array.from(host.children)) {
    const id = g.getAttribute('plait-data-id')
    const e = id && items.get(id)
    if (!e) continue
    // Keep opacity on the artwork only, separate from Plait's selection layer.
    if (typeof e.opacity === 'number' && e.opacity >= 0 && e.opacity < 1) {
      g.setAttribute('opacity', String(e.opacity))
      g.setAttribute('data-mori-opacity', '')
    } else if (g.hasAttribute('data-mori-opacity')) {
      g.removeAttribute('opacity')
      g.removeAttribute('data-mori-opacity')
    }
    if (!canInk(e)) continue
    const style = inkOf(e), texture = textureOf(e), corner = cornerOf(e)
    const reset = style === 'clean' && texture === 'solid' && corner === 'native'
    if (reset && !g.hasAttribute('data-ink-group')) continue
    if (reset) g.removeAttribute('data-ink-group')
    else g.setAttribute('data-ink-group', style)
    const linear = e.type === 'arrow-line' || e.type === 'vector-line'
    const key = [style,texture,corner,e.shape,e.moriSeed,e.strokeWidth,e.strokeColor,e.strokeStyle,
      e.fill,e.source?.marker,e.target?.marker].join('/')
    const paths = Array.from(g.querySelectorAll<SVGPathElement>('path[stroke]:not([data-mori-hatch])'))
      .filter(p => !p.closest('mask,defs,clipPath,foreignObject') && p.getAttribute('d') &&
        !['none','transparent'].includes(p.getAttribute('stroke')!) && p.getAttribute('stroke-width') !== '0')
    const fresh = (p: SVGPathElement) => {
      const old = cache.get(p)
      return old?.key === key && old.rendered === p.getAttribute('d')
    }
    if (paths.every(fresh)) continue
    const dirty = linear ? paths : paths.filter(p=>!fresh(p))
    for (const path of dirty) {
      const old = cache.get(path)
      if (!old) continue
      const current = path.getAttribute('d')!
      old.undo()
      if (current !== old.rendered) path.setAttribute('d',current)
      cache.delete(path)
    }
    if (reset || !paths.length) continue
    const seed = e.moriSeed || seedOf(e.id)
    if (linear) {
      if (style === 'clean' && corner !== 'round') continue
      const strokes = connector(e,paths[0],seed)
      paths.forEach((path,i)=>paint(path,strokes[i],style,texture,key))
      continue
    }
    const ordinals = new Map<string,number>()
    for (const path of paths) {
      const node = path.closest('[plait-data-id]')?.getAttribute('plait-data-id') || e.id
      const index = ordinals.get(node) ?? 0
      ordinals.set(node,index+1)
      if (fresh(path)) continue
      const prev = path.previousElementSibling
      const interior = prev?.getAttribute('fill')
      const bg = prev?.localName === 'path' && interior && interior !== 'none' && interior !== 'transparent' ? prev : undefined
      const pathSeed = node === e.id && !index ? seed : seedOf(node + '-' + index)
      paint(path,shape(e,path,pathSeed,bg ? interior! : null),style,texture,key,bg)
    }
  }
}
