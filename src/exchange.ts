import { normalizeEmbedUrl } from './embedUrl.ts'
import { fontChoices } from '../packages/react-text/src/fontChoices.ts'
import { uid } from './uid.ts'
import { defaults, normalizeDynamics } from '../packages/drawnix/src/plugins/freehand/dynamics.ts'
import { normalizeTip } from '../packages/drawnix/src/plugins/freehand/tip.ts'
import { isNib } from '../packages/drawnix/src/plugins/freehand/nibs.ts'
import { seedOf } from '../packages/excalidraw/seed.ts'
import { type PlaitBoard, type PlaitElement, type Point, getRectangleByElements } from '@plait/core'
import { Node } from 'slate'
import { toArrowhead } from './excalidraw.ts'

const roughness = (ink: unknown) => (ink === 'sketch' ? 2 : ink === 'ink' ? 1 : 0)

type Box = { x: number; y: number; width: number; height: number }
type Output = Box & {
  id: string
  type: string
  angle: number
  strokeColor: string
  backgroundColor: string
  boundElements: { type: string; id: string }[]
  [key: string]: unknown
}

async function bitmap(value: string) {
  if (!/^data:image\/svg/i.test(value)) return value
  const image = new Image()
  image.src = value
  await image.decode()
  const canvas = document.createElement('canvas')
  const scale = Math.min(2, 2048 / Math.max(image.naturalWidth, image.naturalHeight))
  canvas.width = Math.max(1, image.naturalWidth * scale)
  canvas.height = Math.max(1, image.naturalHeight * scale)
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/png')
}

export async function toExcalidraw(board: PlaitBoard) {
  const elements: Output[] = []
  const files: Record<string, unknown> = {}
  const now = Date.now()
  let simplified = 0
  let owner:PlaitElement|undefined
  function item(type: string, box: Box, id = uid() as string): Output {
    const obj: Output = {
      ...box,
      type,
      id,
      angle: 0,
      strokeColor: '#343547',
      backgroundColor: 'transparent',
      fillStyle: 'solid',
      strokeWidth: 1,
      strokeStyle: 'solid',
      roughness: 0,
      opacity: 100,
      groupIds: [],
      frameId: owner?.moriFrameId ?? null,
      roundness: null,
      seed: seedOf(id),
      version: 1,
      versionNonce: elements.length + 20,
      isDeleted: false,
      boundElements: [],
      updated: now,
      link: null,
      locked: owner?.locked===true,
    }
    elements.push(obj)
    return obj
  }
  function label(text: PlaitElement['text'], box: Box, shape?: Output) {
    if (!text) return
    const content = Node.string(text)
    if (!content) return
    const mark = text.children[0]
    const fontSize = Math.max(8, Number(mark['font-size']) || 16)
    const height = fontSize * 1.25 * content.split('\n').length
    const obj = item('text', { x: box.x, y: box.y + (box.height - height) / 2, width: box.width, height })
    Object.assign(obj, {
      fontSize,
      fontFamily: fontChoices.find(f => f.family === mark['font-family'])?.id ?? 2,
      text: content,
      originalText: content,
      textAlign: shape ? 'center' : 'left',
      verticalAlign: shape ? 'middle' : 'top',
      containerId: shape?.id || null,
      angle: shape?.angle ?? owner?.angle ?? 0,
      lineHeight: 1.25,
      autoResize: !shape && owner?.shape === 'text' && owner.autoSize === true,
      strokeColor: mark.color || '#242433',
    })
    shape?.boundElements.push({ type: 'text', id: obj.id })
  }
  function path(e: PlaitElement, pts: Point[], type: string) {
    const [x, y] = pts[0]
    // Use the same tiny offset as a stationary pen lift. Excalidraw may
    // discard a zero-size object, so only adjust the exported point list.
    if (type === 'freedraw' && pts.every(p => p[0] === x && p[1] === y)) {
      pts = pts.slice()
      pts[Math.max(1, pts.length - 1)] = [x + 0.0001, y + 0.0001]
    }
    const xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1])
    const line = item(
      type,
      { x, y, width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) },
      e.id,
    )
    Object.assign(line, {
      angle: e.angle || 0,
      seed: e.moriSeed || line.seed,
      opacity: Math.round((e.opacity ?? 1) * 100),
      strokeStyle: e.strokeStyle || 'solid',
      roundness: e.shape === 'curve' ? { type: 2 } : null,
      roughness: roughness(e.moriInk),
      points: pts.map((p) => [p[0] - x, p[1] - y]),
      strokeColor: e.strokeColor || '#6967a4',
      strokeWidth: e.strokeWidth || 2,
      lastCommittedPoint: null,
      startBinding: null,
      endBinding: null,
      startArrowhead: null,
      endArrowhead: type === 'arrow' ? 'arrow' : null,
    })
    if (type === 'freedraw') {
      const pressures = e.pressures && e.pressures.length === e.points?.length ? e.pressures : []
      const classic = e.moriBrush === 'classic'
      const dynamics = normalizeDynamics(classic, e.moriDynamics)
      const original = defaults(false)
      const constant = e.moriPressure === 'constant'
      // Excalidraw renders only variability and streamline natively. Preserve
      // additional settings as typed extension data for MoriBoard round trips.
      const tuned = dynamics.thinning !== original.thinning || dynamics.smoothing !== original.smoothing
      const nib = isNib(e.moriNib) ? e.moriNib : undefined
      const tip = normalizeTip(e.moriTip)
      if (tip || classic || nib || e.moriInkVersion === 2 || (!constant && tuned)) simplified++
      if (tip || classic || nib || tuned || e.moriInkVersion === 1 || e.moriInkVersion === 2) {
        line.customData = { moriBrush: {
          engine: classic ? 'classic' : 'excalidraw',
          ...(nib ? { nib, pattern: e.moriPattern } : {}),
          ...(tip ? {tip} : {}),
          ...(e.moriInkVersion === 2 && e.moriAdaptiveInk ? { adaptive: true } : {}),
          ...(e.moriInkVersion === 1 || e.moriInkVersion === 2 ? { version: e.moriInkVersion } : {}),
          thinning: dynamics.thinning, smoothing: dynamics.smoothing,
        } }
      }
      Object.assign(line, {
        strokeOptions: {
          variability: constant || (classic && !pressures.length) ? 'constant' : 'variable',
          streamline: dynamics.streamline,
        },
        pressures: pressures.length === 1 ? [pressures[0], pressures[0]] : pressures,
        simulatePressure: !pressures.length,
        backgroundColor: e.fill || 'transparent',
        fillStyle: e.moriFill || 'solid',
      })
    }
    return line
  }
  function mind(e: PlaitElement, parent?: Output, appearance = e) {
    const { moriInk } = appearance
    const { x, y, width, height } = getRectangleByElements(board, [e], false)
    const box = { x, y, width, height }
    if (parent) {
      const a: Point = [parent.x + parent.width / 2, parent.y + parent.height / 2]
      const b: Point = [x + width / 2, y + height / 2]
      const dx = b[0] - a[0],
        dy = b[1] - a[1]
      const edge = (sign: number, w: number, h: number, p: Point): Point => {
        const ratio = 0.5 / Math.max(Math.abs(dx) / w, Math.abs(dy) / h, 0.001)
        return [p[0] + sign * ratio * dx, p[1] + sign * ratio * dy]
      }
      path(
        { id: uid(), strokeColor: e.branchColor, strokeWidth: e.branchWidth, moriInk },
        [edge(1, parent.width, parent.height, a), edge(-1, width, height, b)],
        'line',
      )
    }
    const shape = item('rectangle', box, e.id)
    Object.assign(shape, {
      roughness: roughness(moriInk),
      fillStyle: appearance.moriFill || 'solid',
      roundness: appearance.moriCorner === 'square' ? null : { type: 3 },
      backgroundColor: e.fill || 'transparent',
      strokeColor: e.strokeColor || e.branchColor || '#8176d4',
    })
    label(e.data.topic, box, shape)
    if (!e.isCollapsed) e.children?.forEach((child) => mind(child, shape, appearance))
  }
  for (const e of board.children) {
    owner=e
    if (e.type === 'mind' || e.type === 'mindmap') {
      mind(e)
      simplified++
      continue
    }
    if (!e.points?.length) {
      simplified++
      continue
    }
    if (e.type === 'freehand' || e.type === 'arrow-line' || e.type === 'vector-line') {
      if (e.type === 'freehand') {
        if(e.moriRegion){
          const line=path(e,e.points,'line')
          Object.assign(line,{polygon:true,backgroundColor:e.fill,fillStyle:e.moriFill||'solid',
            strokeColor:'transparent',angle:e.angle||0,customData:{moriRegion:true}})
        }else path(e, e.points, 'freedraw')
        continue
      }
      const { head: startArrowhead, original: source } = toArrowhead(e.source)
      const { head: endArrowhead, original: target } = toArrowhead(e.target)
      const line = path(e, e.points, startArrowhead || endArrowhead ? 'arrow' : 'line')
      Object.assign(line, { startArrowhead, endArrowhead })
      if (source || target) line.customData = { moriMarkers: { source, target } }
      if (source || target || e.source?.boundId || e.target?.boundId || e.texts?.length || e.shape === 'elbow')
        simplified++
      for (const t of e.texts || []) label(t.text, line)
      continue
    }
    const [[x, y], [r, b]] = e.points
    const box = { x: Math.min(x, r), y: Math.min(y, b), width: Math.abs(r - x), height: Math.abs(b - y) }
    if(e.moriFrame){
      Object.assign(item('frame',box,e.id),{angle:e.angle||0,name:e.moriFrame.name,customData:{moriClip:e.moriFrame.clip}})
      continue
    }
    if(e.moriEmbed){
      const link=normalizeEmbedUrl(e.moriEmbed.url)
      if(link)Object.assign(item('embeddable',box,e.id),{link,angle:e.angle||0})
      else simplified++
      continue
    }
    if (e.type === 'image') {
      if (!e.url?.startsWith('data:image/')) {
        simplified++
        continue
      }
      const fileId = uid()
      const dataURL = await bitmap(e.url)
      if (dataURL !== e.url) simplified++
      files[fileId] = {
        id: fileId,
        dataURL,
        mimeType: dataURL.slice(5, dataURL.indexOf(';')),
        created: now,
      }
      Object.assign(item('image', box, e.id), {
        angle: e.angle || 0,
        fileId,
        status: 'saved',
        scale: [1, 1],
        crop: null,
      })
      continue
    }
    if (e.shape === 'text') {
      label(e.text, box)
      continue
    }
    const basic = ['rectangle', 'diamond', 'ellipse'].includes(e.shape)
    if (!basic && e.shape !== 'roundRectangle') simplified++
    const shape = item(basic ? e.shape : 'rectangle', box, e.id)
    Object.assign(shape, {
      seed: e.moriSeed || shape.seed,
      opacity: Math.round((e.opacity ?? 1) * 100),
      roughness: roughness(e.moriInk),
      angle: e.angle || 0,
      fillStyle: e.moriFill || 'solid',
      strokeStyle: e.strokeStyle || 'solid',
      strokeColor: e.strokeColor || '#45465a',
      strokeWidth: e.strokeWidth || 1,
      backgroundColor: e.fill || 'transparent',
      roundness:
        e.moriCorner !== 'square' && (e.shape === 'roundRectangle' || e.moriCorner === 'round')
          ? { type: e.shape === 'diamond' ? 2 : 3 }
          : null,
    })
    label(e.text, box, shape)
  }
  return {
    data: {
      type: 'excalidraw',
      version: 2,
      source: 'MoriBoard',
      elements,
      files,
      appState: { viewBackgroundColor: '#ffffff' },
    },
    simplified,
  }
}
