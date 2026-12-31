import { useEffect, useState } from 'react'
import { getSelectedElements, type PlaitBoard } from '@plait/core'
import { snapshot, rasterize, asSvg, maxRasterScale, type Preview } from '../packages/drawnix/src/utils/board-snapshot'
import { canCopySelectionAs } from '../packages/drawnix/src/utils/image'
import { Icon } from './icons'
import { download } from './storage'
import { boardPdf, type PdfPaper } from './pdfExport'
import './imageExport.css'

type Props = {
  board: PlaitBoard
  title: string
  close: () => void
  toast: (message: string) => void
}
function Options({ board, title, close, toast, pdf }: Props & { pdf: boolean }) {
  const [paper, setPaper] = useState<PdfPaper>('fit')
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
  const oversized = preview && (matchMedia('(pointer: coarse)').matches
    ? scale > maxRasterScale(preview) : width > 16384 || height > 16384 || width * height > 32_000_000)
  async function save(kind: 'png' | 'svg' | 'copy' | 'pdf') {
    if (!preview || failed || busy || ((kind === 'png' || kind === 'copy') && oversized)) return
    setBusy(true)
    try {
      if (kind === 'copy') {
        // Supply the promise during the tap so WebKit sees an active user gesture.
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': rasterize(preview, scale) })])
        toast('已复制 PNG 图片')
      } else {
        const blob = kind === 'pdf' ? await boardPdf(preview, paper) : kind === 'svg'
          ? asSvg(preview)
          : await rasterize(preview, scale)
        const suffix = selectedOnly ? '-' + (frame?.moriFrame.name || '选区') : ''
        download(title + suffix + '.' + kind, blob)
      }
      close()
    } catch {
      toast(kind === 'pdf' ? 'PDF 导出失败，请缩小选区后重试' : kind === 'copy' ? '无法写入剪贴板，请下载 PNG' : '导出失败，请降低倍率或缩小选区')
    } finally {
      setBusy(false)
    }
  }
  return <div className="export-options">
    <div className="export-preview" aria-busy={busy}>
      {failed ? '预览失败，请重新选择内容' : preview ?
        <img src={preview.url} alt="导出图片预览" onError={() => setFailed(true)}/> : '正在生成预览…'}
    </div>
    <label>
      <input type="checkbox" disabled={!selection.length || busy} checked={selectedOnly}
        onChange={e => setSelectedOnly(e.target.checked)}/>
      {frame ? '仅导出画框（' + frame.moriFrame.name + '）' :
        '仅导出选区' + (selection.length ? '（' + selection.length + '）' : '（未选中）')}
    </label>
    {pdf ? <>
      <div className="export-scales" role="group" aria-label="PDF 纸张">
        {(['fit', 'a4'] as const).map(size => <button key={size} type="button" disabled={busy}
          aria-pressed={paper === size} onClick={() => setPaper(size)}>
          {size === 'fit' ? '适合内容' : 'A4'}
        </button>)}
      </div>
      <p className="pdf-summary">{paper === 'fit' ? '按内容比例生成单页' :
        (preview && preview.width > preview.height ? 'A4 横向' : 'A4 纵向') + ' · 等比缩放至一页'}，文字以图片保存。</p>
      <button className="primary wide" type="button" disabled={!preview || failed || busy}
        onClick={() => void save('pdf')}><Icon name="download"/>{busy ? '正在生成 PDF…' : '下载 PDF'}</button>
    </> : <>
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
        <button type="button" disabled={!preview || failed || busy || oversized} className="primary" onClick={() => void save('png')}>下载 PNG</button>
        <button type="button" disabled={!preview || failed || busy} onClick={() => void save('svg')}>下载 SVG</button>
        {canCopySelectionAs('png') && <button type="button" disabled={!preview || failed || busy || oversized}
          title="复制 PNG" aria-label="复制 PNG" onClick={() => void save('copy')}><Icon name="dup" size={17}/></button>}
      </div>
    </>}
  </div>
}

export function ImageExport(props: Props) {
  const [open, setOpen] = useState<'image' | 'pdf' | null>(null)
  return <div className="image-export">
    {(['image', 'pdf'] as const).map(kind => <div key={kind}>
      <button type="button" className="action" aria-expanded={open === kind}
        disabled={!props.board.children.length} onClick={() => setOpen(open === kind ? null : kind)}>
        <Icon name={kind === 'pdf' ? 'page' : 'gallery'}/>
        <span>{kind === 'pdf' ? '导出 PDF' : '图片导出设置'}</span><Icon name="down" size={16}/>
      </button>
      {open === kind && <Options {...props} pdf={kind === 'pdf'}/>}
    </div>)}
  </div>
}
