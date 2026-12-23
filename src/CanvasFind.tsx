// Result list and navigation adapted from Excalidraw SearchMenu (9743fa54, MIT).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { BoardTransforms, getViewportOrigination, PlaitBoard } from '@plait/core'
import { Icon } from './icons'
import './canvasFind.css'

type Hit = { range: Range; before: string; text: string; after: string }
const limit = 500

// Search the rendered Slate leaves together, including matches split by formatting.
// Ranges stay outside Slate's selection and don't alter the document or the export.
function search(board: PlaitBoard, query: string) {
  const hits: Hit[] = []
  if (!query) return hits
  const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu')
  const scene = PlaitBoard.getElementHost(board)
  for (const container of scene.querySelectorAll('.plait-text-container')) {
    const leaves: {node: Text; offset: number}[] = []
    let source = ''
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.nodeValue || node.parentElement?.closest('[data-slate-zero-width]')) continue
      leaves.push({node: node as Text, offset: source.length})
      source += node.nodeValue
    }
    let i = 0
    for (const match of source.matchAll(pattern)) {
      const start = match.index!
      const end = start + match[0].length
      while (leaves[i+1]?.offset <= start) i++
      const range = document.createRange()
      range.setStart(leaves[i].node, start - leaves[i].offset)
      while (leaves[i+1]?.offset < end) i++
      range.setEnd(leaves[i].node, end - leaves[i].offset)
      if (!range.getBoundingClientRect().width) continue
      hits.push({ range, text: match[0],
        before: (start > 16 ? '…' : '') + source.slice(Math.max(0,start-16),start),
        after: source.slice(end,end+32) + (source.length > end+32 ? '…' : '') })
      if (hits.length === limit) return hits
    }
  }
  return hits
}

type Props = { board: PlaitBoard; onClose: () => void }

export function CanvasFind({board, onClose}: Props) {
  const panel = useRef<HTMLElement>(null)
  const [start] = useState(()=>({origin:getViewportOrigination(board), zoom:board.viewport.zoom}))
  const [query,setQuery] = useState('')
  const [cursor,setCursor] = useState(0)
  const hits = useMemo(()=>search(board,query.trim()), [board,board.children,query])
  const index = Math.min(cursor, hits.length-1)
  const current = hits[index]
  const [marks,setMarks] = useState<{box:DOMRect; active:boolean}[]>([])
  const step = (direction:number) => {
    if (hits.length) setCursor((index + hits.length + direction) % hits.length)
  }

  useEffect(()=>{
    function key(e: KeyboardEvent) {
      if (e.isComposing) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        if (start.origin) BoardTransforms.updateViewport(board,start.origin,start.zoom)
        onClose()
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        e.stopPropagation()
        panel.current?.querySelector('input')?.select()
      }
    }
    window.addEventListener('keydown',key,true)
    return ()=>window.removeEventListener('keydown',key,true)
  },[board,onClose,start])

  useLayoutEffect(()=>{
    if (!current || !panel.current) return
    const hit = current.range.getBoundingClientRect()
    const host = PlaitBoard.getBoardContainer(board).getBoundingClientRect()
    const menu = panel.current.getBoundingClientRect()
    const origin = getViewportOrigination(board)
    if (!origin || !hit.width) return
    const zoom = board.viewport.zoom
    const targetZoom = Math.min(Math.max(zoom,1),Math.max(.25,(host.width-48)*zoom/hit.width))
    const compact = menu.left - host.left < 320
    const x = (compact ? host.width : menu.left-host.left) / 2
    const y = (host.height + (compact ? menu.bottom-host.top : 0)) / 2
    BoardTransforms.updateViewport(board,[
      origin[0]+(hit.left-host.left+hit.width/2)/zoom-x/targetZoom,
      origin[1]+(hit.top-host.top+hit.height/2)/zoom-y/targetZoom,
    ],targetZoom)
    panel.current.querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'})
  },[board,current])

  useLayoutEffect(()=>{
    if (!current) { setMarks([]); return }
    const host = PlaitBoard.getBoardContainer(board)
    let frame = 0
    function measure() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(()=>setMarks(hits.flatMap(hit =>
        Array.from(hit.range.getClientRects(),box=>({box,active:hit===current})))
        .filter(({box})=>box.width && box.right>0 && box.bottom>0 && box.left<innerWidth && box.top<innerHeight)))
    }
    const resize = new ResizeObserver(measure)
    resize.observe(host)
    const observer = new MutationObserver(measure)
    observer.observe(host,{subtree:true,attributes:true,attributeFilter:['transform','viewBox']})
    host.addEventListener('scroll',measure,true)
    measure()
    return ()=>{
      host.removeEventListener('scroll',measure,true)
      observer.disconnect()
      resize.disconnect()
      cancelAnimationFrame(frame)
    }
  },[board,current,hits,board.viewport.zoom])

  return <>
    <div className="canvas-find-marks" aria-hidden="true">
      {marks.map(({box,active},i)=><span key={i} className={active?'current':''}
        style={{left:box.x,top:box.y,width:box.width,height:box.height}}/>)}
    </div>
    <section className="canvas-find dock" ref={panel} aria-label="查找画布文字"
      onKeyDown={e=>{
        if (e.nativeEvent.isComposing || e.key!=='Enter' || !(e.target instanceof HTMLInputElement)) return
        e.preventDefault()
        step(e.shiftKey?-1:1)
      }}>
      <div className="canvas-find-header">
        <label><Icon name="search" size={17}/>
          <input autoFocus aria-label="查找画布文字" placeholder="查找画布文字" value={query}
            onChange={e=>{setCursor(0);setQuery(e.target.value)}}/>
        </label>
        <button aria-label="关闭查找" title="关闭并保留当前位置" onClick={onClose}><Icon name="close"/></button>
      </div>
      {query.trim() && <>
        <div className="canvas-find-nav">
          <span role="status">{current ? (index+1)+' / '+hits.length+(hits.length===limit?'＋':'') : '没有找到匹配文字'}</span>
          <button disabled={!current} aria-label="上一个匹配项" title="上一个 · Shift Enter" onClick={()=>step(-1)}><Icon name="down"/></button>
          <button disabled={!current} aria-label="下一个匹配项" title="下一个 · Enter" onClick={()=>step(1)}><Icon name="down"/></button>
        </div>
        <div className="canvas-find-results">
          {hits.map((hit,i)=><button key={i} aria-current={i===index} onClick={()=>setCursor(i)}>
            <span>{hit.before}<mark>{hit.text}</mark>{hit.after}</span>
          </button>)}
        </div>
      </>}
    </section>
  </>
}
