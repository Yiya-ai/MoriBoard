import { useEffect, useState } from 'react'
import { getSelectedElements, type PlaitBoard, type PlaitElement } from '@plait/core'
import { boardToSvg } from '../packages/drawnix/src/utils/font-export'
import { getBackgroundColor } from '../packages/drawnix/src/utils/color'
import { canCopySelectionAs } from '../packages/drawnix/src/utils/image'
import { Icon } from './icons'
import { download } from './storage'
import './imageExport.css'

type Props = {
  board: PlaitBoard
  title: string
  close: () => void
  toast: (message: string) => void
}
type Preview = { svg: string; url: string; width: number; height: number }

// Use the same Plait snapshot and embedded typefaces for preview, file, and clipboard.
async function snapshot(board: PlaitBoard, elements: PlaitElement[] | undefined, transparent: boolean) {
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

async function rasterize(preview: Preview, scale: number) {
  const image = new Image()
  image.src = preview.url
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = preview.width * scale
  canvas.height = preview.height * scale
  const context = canvas.getContext('2d')
  if (!context) throw Error('无法生成画布')
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(Error('PNG 编码失败')), 'image/png')
  })
}

function Options({ board, title, close, toast }: Props) {
  const [selection] = useState(() => [...getSelectedElements(board)])
  const frame = selection.length === 1 && selection[0].moriFrame ? selection[0] : undefined
  const [selectedOnly, setSelectedOnly] = useState(!!selection.length)
  const [transparent, setTransparent] = useState(false)
  const [scale, setScale] = useState(2)
  const [preview, setPreview] = useState<Preview>()
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let active = true
    setPreview(undefined)
    setFailed(false)
    snapshot(board, selectedOnly ? selection : undefined, transparent)
      .then(result => { if (active) setPreview(result) })
      .catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [board, selectedOnly, selection, transparent])
  const width = (preview?.width ?? 0) * scale
  const height = (preview?.height ?? 0) * scale
  const oversized = width > 16384 || height > 16384 || width * height > 32_000_000
  async function save(kind: 'png' | 'svg' | 'copy') {
    if (!preview || busy || (kind !== 'svg' && oversized)) return
    setBusy(true)
    try {
      if (kind === 'copy') {
        // Supply the promise during the tap so WebKit sees an active user gesture.
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': rasterize(preview, scale) })])
        toast('已复制 PNG 图片')
      } else {
        const blob = kind === 'svg'
          ? new Blob([preview.svg], { type: 'image/svg+xml' })
          : await rasterize(preview, scale)
        const suffix = selectedOnly ? '-' + (frame?.moriFrame.name || '选区') : ''
        download(title + suffix + '.' + kind, blob)
      }
      close()
    } catch {
      toast(kind === 'copy' ? '无法写入剪贴板，请下载 PNG' : '导出失败，请降低倍率或缩小选区')
    } finally {
      setBusy(false)
    }
  }
  return <div className="export-options">
    <div className="export-preview">
      {failed ? '预览失败，请重新选择内容' : preview ?
        <img src={preview.url} alt="导出图片预览" onError={() => setFailed(true)}/> : '正在生成预览…'}
    </div>
    <label>
      <input type="checkbox" disabled={!selection.length || busy} checked={selectedOnly}
        onChange={e => setSelectedOnly(e.target.checked)}/>
      {frame ? '仅导出画框（' + frame.moriFrame.name + '）' :
        '仅导出选区' + (selection.length ? '（' + selection.length + '）' : '（未选中）')}
    </label>
    <label>
      <input type="checkbox" checked={transparent} disabled={busy} onChange={e => setTransparent(e.target.checked)}/>
      透明背景
    </label>
    <div className="export-size">PNG 倍率 <output>{preview && width + ' × ' + height + ' px'}</output></div>
    <div className="export-scales" role="group" aria-label="PNG 倍率">
      {[1, 2, 3, 4].map(n => <button key={n} type="button" disabled={busy} aria-pressed={n === scale}
        onClick={() => setScale(n)}>{n}×</button>)}
    </div>
    {oversized && <p role="status">图片过大，请降低倍率、缩小选区或下载 SVG。</p>}
    <div className="export-downloads">
      <button type="button" disabled={!preview || busy || oversized} className="primary" onClick={() => void save('png')}>下载 PNG</button>
      <button type="button" disabled={!preview || busy} onClick={() => void save('svg')}>下载 SVG</button>
      {canCopySelectionAs('png') && <button type="button" disabled={!preview || busy || oversized}
        title="复制 PNG" aria-label="复制 PNG" onClick={() => void save('copy')}><Icon name="dup" size={17}/></button>}
    </div>
  </div>
}

export function ImageExport(props: Props) {
  const [open, setOpen] = useState(false)
  return <div className="image-export">
    <button type="button" className="action" aria-expanded={open}
      disabled={!props.board.children.length} onClick={() => setOpen(!open)}>
      <Icon name="gallery"/><span>图片导出设置</span><Icon name="down" size={16}/>
    </button>
    {open && <Options {...props}/>}
  </div>
}
