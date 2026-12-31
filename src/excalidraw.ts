import { normalizeEmbedUrl } from './embedUrl.ts'
import { fontChoices } from '../packages/react-text/src/fontChoices.ts'
import { uid } from './uid.ts'
import { normalizeDynamics } from '../packages/drawnix/src/plugins/freehand/dynamics.ts'
import { normalizeTip } from '../packages/drawnix/src/plugins/freehand/tip.ts'
import { isNib } from '../packages/drawnix/src/plugins/freehand/nibs.ts'
import type { PlaitElement } from '@plait/core'

type Item = Record<string, unknown>
type Point = [number, number]
type ImportResult = { children: PlaitElement[]; skipped: number; flattened: number }

const record = (v: unknown): v is Item => !!v && typeof v === 'object' && !Array.isArray(v)
const coord = (v: unknown): v is number => typeof v === 'number' && Math.abs(v) <= 1e7
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const color = (v: unknown, fallback: string) =>
  typeof v === 'string' && /^(?:#[a-f\d]{3,4}|#[a-f\d]{6}|#[a-f\d]{8}|transparent)$/i.test(v)
    ? v
    : fallback

function pathPoints(raw: unknown, x: number, y: number, angle: number, ink: boolean): Point[] | null {
  if (!Array.isArray(raw) || raw.length < (ink ? 1 : 2) || raw.length > 30000) return null
  const points: Point[] = []
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity
  for (const pair of raw) {
    if (!Array.isArray(pair) || !coord(pair[0]) || !coord(pair[1])) return null
    const px = x + pair[0],
      py = y + pair[1]
    left = Math.min(left, px)
    right = Math.max(right, px)
    top = Math.min(top, py)
    bottom = Math.max(bottom, py)
    points.push([px, py])
  }
  // A tap is a valid ink stroke, but not a line or arrow.
  if (left === right && top === bottom) return ink ? points : null
  if (!angle) return points
  const cx = (left + right) / 2,
    cy = (top + bottom) / 2
  const cos = Math.cos(angle),
    sin = Math.sin(angle)
  return points.map(([px, py]) => [
    cx + (px - cx) * cos - (py - cy) * sin,
    cy + (px - cx) * sin + (py - cy) * cos,
  ])
}

// Excalidraw packages/element/src/{types,arrowheads}.ts (MIT). Native
// arrowheads stay editable there. Keep Plait-only distinctions in customData.
const approximations = new Map([
  ['open-triangle', 'arrow'], ['one-side-up', 'arrow'], ['one-side-down', 'arrow'],
  ['sharp-arrow', 'triangle'], ['single-slash', 'bar'],
])
const externalHeads = new Set([
  'circle', 'circle_outline', 'diamond', 'diamond_outline', 'cardinality_one', 'cardinality_many',
  'cardinality_one_or_many', 'cardinality_exactly_one', 'cardinality_zero_or_one', 'cardinality_zero_or_many',
])
const legacyHeads = new Map([
  ['dot', 'circle'], ['crowfoot_one', 'cardinality_one'],
  ['crowfoot_many', 'cardinality_many'], ['crowfoot_one_or_many', 'cardinality_one_or_many'],
])

export function toArrowhead(handle: unknown): { head: string | null; original?: string } {
  if (!record(handle) || !handle.marker || handle.marker === 'none') return { head: null }
  const { marker, moriExcalidrawArrowhead } = handle
  if (marker === 'solid-triangle') return { head: 'triangle' }
  if (marker === 'hollow-triangle') return { head: 'triangle_outline' }
  if (marker === 'arrow' && typeof moriExcalidrawArrowhead === 'string' && externalHeads.has(moriExcalidrawArrowhead)) {
    return { head: moriExcalidrawArrowhead }
  }
  if (typeof marker === 'string') {
    const head = approximations.get(marker)
    if (head) return { head, original: marker }
  }
  return { head: 'arrow' }
}

// Only import inline raster files. Never dereference a source URL or copy source HTML.
function imageUrl(files: Item, key: unknown) {
  if (typeof key !== 'string' || !Object.prototype.hasOwnProperty.call(files, key)) return
  const file = files[key]
  if (!record(file)) return
  const url = file.dataURL
  if (
    typeof url === 'string' &&
    url.length <= 16_000_000 &&
    /^data:image\/(?:png|jpeg|webp|gif);base64,[a-z\d+/]+={0,2}$/i.test(url)
  )
    return url
}

// The counts refer to visible source objects. A flattened item remains editable,
// but has lost at least one structural or rendering feature during conversion.
export function fromExcalidraw(data: unknown): ImportResult {
  if (!record(data) || data.type !== 'excalidraw' || !Array.isArray(data.elements)) {
    throw new Error('不是有效的 Excalidraw 场景文件')
  }
  if (data.elements.length > 10000) throw new Error('场景超过 10000 个元素，请分批导入')
  const files = record(data.files) ? data.files : {}
  const result: ImportResult = { children: [], skipped: 0, flattened: 0 }
  const shapes = new Map<string, PlaitElement>()
  const frameIds=new Map<string,string>()
  const labels=new Map<PlaitElement,string>()
  const members=new Map<PlaitElement,string>()
  const degraded = new Set<string>()
  const lines: { line: PlaitElement; raw: Item }[] = []
  let imageBytes = 0,
    pointCount = 0

  function convert(raw: Item): PlaitElement | null {
    const { type, x, y, width, height } = raw
    if (!coord(x) || !coord(y)) return null
    const id = uid()
    const angle = coord(raw.angle) ? raw.angle : 0
    const opacity = coord(raw.opacity) ? clamp(raw.opacity / 100, 0, 1) : 1
    const strokeColor = color(raw.strokeColor, '#1e1e1e')
    const fill = color(raw.backgroundColor, 'transparent')
    // Excalidraw's seed is a 32-bit integer, independent of the new Plait ID.
    // Zero switches the upstream generator to Math.random().
    const seed = raw.seed
    const moriSeed =
      typeof seed === 'number' && Number.isInteger(seed) && seed !== 0 && seed >= -2147483648 && seed <= 2147483647
        ? seed
        : undefined
    const moriInk = coord(raw.roughness)
      ? raw.roughness >= 1.5
        ? 'sketch'
        : raw.roughness > 0
          ? 'ink'
          : 'clean'
      : undefined
    const style = {
      ...(moriSeed !== undefined ? { moriSeed } : {}),
      ...(fill !== 'transparent' && (raw.fillStyle === 'hachure' || raw.fillStyle === 'cross-hatch')
        ? { moriFill: raw.fillStyle }
        : {}),
      ...(raw.roundness && type === 'diamond' ? { moriCorner: 'round' } : {}),
      strokeColor,
      opacity,
      strokeWidth: coord(raw.strokeWidth) ? clamp(raw.strokeWidth, 0.5, 24) : 1,
      strokeStyle:
        raw.strokeStyle === 'dashed' || raw.strokeStyle === 'dotted' ? raw.strokeStyle : 'solid',
    }
    if (
      (raw.link && type!=='embeddable' && type!=='iframe') ||
      (raw.containerId && type!=='text') ||
      (Array.isArray(raw.groupIds) && raw.groupIds.length) ||
      (fill !== 'transparent' && raw.fillStyle && raw.fillStyle !== 'solid' && !style.moriFill) ||
      (coord(raw.roughness) &&
        raw.roughness > 0 &&
        (type === 'line' || type === 'arrow' || type === 'rectangle' || type === 'ellipse' || type === 'diamond') &&
        (!moriSeed || ![1, 2].includes(raw.roughness)))
    ) {
      degraded.add(id)
    }
    if (type === 'freedraw' || type === 'draw' || type === 'line' || type === 'arrow') {
      const points = pathPoints(raw.points, x, y, angle, type === 'freedraw' || type === 'draw')
      if (!points) return null
      pointCount += points.length
      if (pointCount > 250000) throw new Error('笔迹点数过多，请分批导入')
      if(type==='line' && points.length>=3 && fill!=='transparent' &&
          ((record(raw.customData)&&raw.customData.moriRegion===true) ||
           (raw.polygon===true && (strokeColor==='transparent'||strokeColor==='#00000000')))){
        return {id,type:'freehand',shape:'nibPen',points,fill,...style,strokeColor:'#00000000',strokeWidth:1,moriRegion:true}
      }
      if (type === 'freedraw' || type === 'draw') {
        const pressures =
          raw.simulatePressure !== true &&
          Array.isArray(raw.pressures) &&
          raw.pressures.length === points.length &&
          raw.pressures.every((v) => typeof v === 'number' && v >= 0 && v <= 1)
            ? raw.pressures
            : undefined
        const options = record(raw.strokeOptions) ? raw.strokeOptions : {}
        const metadata = record(raw.customData) ? raw.customData.moriBrush : undefined
        const extra = record(metadata) && (metadata.engine === 'classic' || metadata.engine === 'excalidraw')
          ? metadata : {}
        const classic = extra.engine === 'classic'
        const tip = normalizeTip(extra.tip)
        const constant = options.variability === 'constant'
        const dynamics = normalizeDynamics(classic, {
          streamline: typeof options.streamline === 'number' ? options.streamline : undefined,
          smoothing: typeof extra.smoothing === 'number' ? extra.smoothing : undefined,
          thinning: typeof extra.thinning === 'number' ? extra.thinning : undefined,
        })
        const expectsPressure =
          raw.simulatePressure === false ||
          (raw.simulatePressure !== true && Array.isArray(raw.pressures) && raw.pressures.length)
        if ((!constant && !pressures && expectsPressure) || fill !== 'transparent') degraded.add(id)
        return {
          id,
          type: 'freehand',
          shape: 'feltTipPen',
          points,
          fill,
          ...style,
          ...(classic ? { moriBrush: 'classic' } : {}),
          ...(!classic && isNib(extra.nib) ? { moriNib: extra.nib } : {}),
          ...(extra.nib === 'ballpoint' && (extra.pattern === 'dotted' || extra.pattern === 'dashed')
            ? { moriPattern: extra.pattern } : {}),
          ...(tip ? {moriTip:tip} : {}),
          ...(extra.version === 2 && extra.adaptive === true ? { moriAdaptiveInk:true } : {}),
          ...(extra.version === 1 || extra.version === 2 ? { moriInkVersion: extra.version } : {}),
          ...(constant ? { moriPressure: 'constant' } : {}),
          ...(raw.strokeOptions || extra.engine ? { moriDynamics: dynamics } : {}),
          // Applying a constant style should not destroy a stylus trajectory.
          ...(pressures ? { pressures } : {}),
        }
      }
      if (raw.elbowed || fill !== 'transparent') degraded.add(id)
      const saved = record(raw.customData) && record(raw.customData.moriMarkers) ? raw.customData.moriMarkers : {}
      const handle = (head: unknown, original: unknown) => {
        if (!head) return { marker: 'none' }
        // A different arrowhead selected in Excalidraw overrides old metadata.
        if (typeof original === 'string' && approximations.get(original) === head) return { marker: original }
        if (head === 'triangle') return { marker: 'solid-triangle' }
        if (head === 'triangle_outline') return { marker: 'hollow-triangle' }
        if (head === 'arrow') return { marker: 'arrow' }
        degraded.add(id)
        if (head === 'bar') return { marker: 'single-slash' }
        if (typeof head === 'string') {
          const native = legacyHeads.get(head) ?? head
          if (externalHeads.has(native)) return { marker: 'arrow', moriExcalidrawArrowhead: native }
        }
        return { marker: 'arrow' }
      }
      const line = {
        id,
        type: 'arrow-line',
        moriInk,
        shape: raw.roundness && !raw.elbowed && points.length > 2 ? 'curve' : 'straight',
        points,
        texts: [],
        ...style,
        source: handle(raw.startArrowhead, saved.source),
        target: handle(raw.endArrowhead === undefined && type === 'arrow' ? 'arrow' : raw.endArrowhead, saved.target),
      }
      lines.push({ line, raw })
      return line
    }
    if (!coord(width) || !coord(height) || width <= 0 || height <= 0) return null
    const points: Point[] = [
      [x, y],
      [x + width, y + height],
    ]
    if (type==='frame' || type==='magicframe') {
      if(type==='magicframe')degraded.add(id)
      const name=typeof raw.name==='string' && raw.name.trim()?raw.name.trim().slice(0,120):'画框 '+(frameIds.size+1)
      const clip=!record(raw.customData) || raw.customData.moriClip!==false
      if(typeof raw.id==='string')frameIds.set(raw.id,id)
      return {id,type:'geometry',shape:'rectangle',points,strokeColor:'#9698ac',strokeWidth:1,fill:'#00000000',
        angle,moriFrame:{name,clip},moriInk:'clean',moriCorner:'square',moriFill:'solid',
        text:{type:'paragraph',align:'center',children:[{text:''}]}}
    }
    if (type==='embeddable' || type==='iframe'){
      const url=typeof raw.link==='string' && normalizeEmbedUrl(raw.link)
      if(!url)return null
      if(type==='iframe')degraded.add(id)
      return {id,type:'geometry',shape:'roundRectangle',points,fill:'#f2f1ff',strokeWidth:1,strokeColor:'#a39fe9',
        angle,moriEmbed:{url},moriInk:'clean',moriCorner:'round',
        text:{type:'paragraph',align:'center',children:[{text:'网页  ·  '+new URL(url).host,'font-size':'17',color:'#494494'}]}}
    }
    if (type === 'image') {
      const url = imageUrl(files, raw.fileId)
      if (!url) return null
      imageBytes += url.length
      if (imageBytes > 48_000_000) throw new Error('图片总量过大，请分批导入')
      if (raw.crop || (Array.isArray(raw.scale) && raw.scale.includes(-1))) degraded.add(id)
      return { id, type, points, angle, opacity, url }
    }
    if (type === 'text') {
      if (typeof raw.text !== 'string' || !raw.text.trim() || raw.text.length > 100000) return null
      const size = coord(raw.fontSize) ? clamp(Math.round(raw.fontSize), 8, 78) : 20
      const font = fontChoices.find(f => f.id === raw.fontFamily)?.family || undefined
      if ((raw.fontFamily && !font && raw.fontFamily !== 2) || (raw.fontSize !== undefined && raw.fontSize !== size)) degraded.add(id)
      const align = raw.textAlign === 'center' || raw.textAlign === 'right' ? raw.textAlign : 'left'
      return {
        id,
        type: 'geometry',
        shape: 'text',
        angle,
        opacity,
        points,
        autoSize: !raw.containerId && raw.autoResize === true,
        text: {
          type: 'paragraph',
          align,
          children: [{ text: raw.text, color: strokeColor, 'font-size': String(size), ...(font && { 'font-family': font }) }],
        },
      }
    }
    if (type !== 'rectangle' && type !== 'ellipse' && type !== 'diamond') return null
    const shape = type === 'rectangle' && raw.roundness ? 'roundRectangle' : type
    const element = {
      id,
      type: 'geometry',
      moriInk,
      shape,
      angle,
      points,
      fill,
      ...style,
      text: { type: 'paragraph', align: 'center', children: [{ text: '' }] },
    }
    if (typeof raw.id === 'string') shapes.set(raw.id, element)
    return element
  }

  for (const raw of data.elements) {
    if (record(raw) && raw.isDeleted === true) continue
    const element = record(raw) ? convert(raw) : null
    if (element && record(raw)) {
      if(raw.type==='text' && typeof raw.containerId==='string')labels.set(element,raw.containerId)
      if(raw.locked===true)element.locked=true
      if(typeof raw.frameId==='string')members.set(element,raw.frameId)
      result.children.push(element)
    } else result.skipped++
  }
  for(const [element,external] of members){
    const id=frameIds.get(external)
    if(id)element.moriFrameId=id
    else degraded.add(element.id)
  }
  // External references can be forward, missing or cyclic. Reject the latter
  // before rendering so parent traversal stays bounded even on untrusted files.
  const frames=new Map(result.children.filter(e=>e.moriFrame).map(e=>[e.id,e]))
  for(const e of members.keys()){
    let id=e.moriFrameId
    for(let depth=0;id;depth++){
      if(id===e.id||depth>=64)throw new Error('画框引用存在循环或嵌套过深')
      id=frames.get(id)?.moriFrameId
    }
  }
  if (!result.children.length) throw new Error('文件中没有可导入的有效元素')

  // Bind community library labels to the editable geometry. Retain unattached,
  // duplicate and arrow captions as independent text to avoid losing content.
  const bound=new Set<PlaitElement>()
  const merged=new Set<PlaitElement>()
  for(const [label,parent] of labels){
    const shape=shapes.get(parent)
    if(!shape || bound.has(shape) || !!label.locked!==!!shape.locked){
      degraded.add(label.id)
      continue
    }
    shape.text=label.text
    bound.add(shape)
    if(degraded.has(label.id))degraded.add(shape.id)
    merged.add(label)
  }
  if(bound.size)result.children=result.children.filter(item=>!merged.has(item))

  // Resolve forward references only after every shape has a fresh local ID.
  for (const { line, raw } of lines) {
    for (const end of ['source', 'target'] as const) {
      const binding = end === 'source' ? raw.startBinding : raw.endBinding
      if (!binding) continue
      const shape =
        record(binding) && typeof binding.elementId === 'string' ? shapes.get(binding.elementId) : null
      if (!shape?.points || !line.points || shape.angle) {
        degraded.add(line.id)
        continue
      }
      const [[x, y], [right, bottom]] = shape.points
      const [px, py] = line.points[end === 'source' ? 0 : line.points.length - 1]
      const connection = [clamp((px - x) / (right - x), 0, 1), clamp((py - y) / (bottom - y), 0, 1)]
      line[end] = { ...line[end], boundId: shape.id, connection }
    }
  }
  result.flattened = result.children.filter((child) => degraded.has(child.id)).length
  return result
}
