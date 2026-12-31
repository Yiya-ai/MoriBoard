import type { PlaitBoard, PlaitElement } from '@plait/core'
import { portableSvg } from './portable-svg'
import { boardToSvg } from './font-export'
import { getBackgroundColor } from './color'

export type Preview = { svg: string; url: string; width: number; height: number }

// Use the same Plait snapshot and embedded typefaces for preview, file, and clipboard.
export async function snapshot(board: PlaitBoard, elements: PlaitElement[] | undefined, transparent: boolean) {
  const source = await boardToSvg(board, {
    elements, padding: 20, fillStyle: '', inlineStyleClassNames: '.plait-text-container', styleNames: ['position'],
  })
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml')
  const root = doc.documentElement
  const box = root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number)
  if (!box || box.length !== 4 || !box.every(Number.isFinite) || box[2] <= 0 || box[3] <= 0) {
    throw Error('图片边界无效')
  }
  // Plait includes the margin in the viewBox but not in width/height. Align
  // both so a straight horizontal or vertical line can still be exported.
  const width = Math.ceil(box[2]), height = Math.ceil(box[3])
  root.setAttribute('width', String(width))
  root.setAttribute('height', String(height))
  root.removeAttribute('style')
  if (!transparent) {
    const color = getBackgroundColor(board)
    const rect = doc.createElementNS('http://www.w3.org/2000/svg', 'rect')
    for (const [i, key] of ['x', 'y', 'width', 'height'].entries()) rect.setAttribute(key, String(box[i]))
    rect.setAttribute('fill', !color || color === 'transparent' ? '#ffffff' : color)
    root.prepend(rect)
  }
  const svg = new XMLSerializer().serializeToString(doc)
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  return { svg, url, width, height }
}

export function maxRasterScale({width, height}: Preview) {
  // Keep automatic exports below the iPad bitmap budget even for large boards.
  return Math.min(8192 / Math.max(width, height), Math.sqrt(12_000_000 / (width * height)))
}

export function asSvg(preview: Preview) {
  return new Blob([portableSvg(preview.svg)], { type: 'image/svg+xml' })
}

export async function rasterize(preview: Preview, scale = Math.min(4, maxRasterScale(preview))) {
  const image = new Image()
  image.src = preview.url
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.floor(preview.width * scale))
  canvas.height = Math.max(1, Math.floor(preview.height * scale))
  try {
    const context = canvas.getContext('2d')
    if (!context) throw Error('无法生成画布')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => blob?.size ? resolve(blob) : reject(Error('PNG 编码失败')), 'image/png')
    })
  } finally {
    canvas.width = canvas.height = 0
  }
}
