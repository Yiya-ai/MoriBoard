// Adapted from Excalidraw 9743fa54 components/EyeDropper.tsx and icons.tsx (MIT).
// Plait draws SVGs. Rasterize only the visible scene, without selection handles.
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { PlaitBoard } from '@plait/core'

const path = 'M4 16l11.7 -11.7a1 1 0 0 1 1.4 0l2.6 2.6a1 1 0 0 1 0 1.4l-11.7 11.7h-4v-4z M11 7l6 6'
export const eyeDropperIcon = <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={path}/></svg>
const cursor = 'url(data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" stroke-linejoin="round"><path d="'+path+'" stroke="white" stroke-width="5" fill="white"/><path d="'+path+'" stroke="#1b1b1f" stroke-width="1.5" fill="none"/></svg>'
) + ') 4 20, crosshair'

async function snapshot(board:PlaitBoard) {
  const svg = PlaitBoard.getElementHost(board).ownerSVGElement!
  const bounds = svg.parentElement!.getBoundingClientRect()
  const scale = Math.min(devicePixelRatio, 4096 / Math.max(bounds.width, bounds.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(bounds.width * scale)
  canvas.height = Math.ceil(bounds.height * scale)
  const ctx = canvas.getContext('2d',{willReadFrequently:true})!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  const backdrop = svg.closest('.plait-board-container')
  if (backdrop) {
    ctx.fillStyle = getComputedStyle(backdrop).backgroundColor
    ctx.fillRect(0,0,canvas.width,canvas.height)
  }
  const copy = svg.cloneNode(true) as SVGSVGElement
  copy.removeAttribute('style')
  copy.setAttribute('width',String(canvas.width))
  copy.setAttribute('height',String(canvas.height))
  copy.setAttribute('viewBox','0 0 '+bounds.width+' '+bounds.height)
  copy.setAttribute('preserveAspectRatio','none')
  // Account for Plait's scroll surface, zoom and pan, including nested transforms.
  Array.from(svg.children).forEach((el,i)=>{
    if (!(el instanceof SVGGraphicsElement)) return
    const m = el.getScreenCTM()
    if (m) copy.children[i].setAttribute('transform',
      'matrix('+[m.a,m.b,m.c,m.d,m.e-bounds.x,m.f-bounds.y].join(' ')+')')
  })
  const image = new Image()
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy))
  await image.decode()
  ctx.drawImage(image,0,0)
  ctx.getImageData(0,0,1,1)
  return {ctx,scale,bounds}
}

type Props = { board: PlaitBoard; onCancel:()=>void; onSelect:(c:string)=>void }
export function EyeDropper({board,onCancel,onSelect}:Props) {
  const preview = useRef<HTMLCanvasElement>(null)
  const badge = useRef<HTMLDivElement>(null)
  const [scene,setScene] = useState<Awaited<ReturnType<typeof snapshot>>>()
  const [failed,setFailed] = useState(false)
  useEffect(()=>{
    let alive = true
    snapshot(board).then(result=>{if(alive) setScene(result)},()=>{if(alive) setFailed(true)})
    return ()=>{alive=false}
  },[board])
  useEffect(()=>{
    const key = (e:KeyboardEvent)=>{
      if (e.key==='Escape' || e.key.toLowerCase()==='i' || e.key==='Alt') onCancel()
      e.stopImmediatePropagation()
      e.preventDefault()
    }
    window.addEventListener('keydown',key,true)
    window.addEventListener('keyup',release,true)
    function release(e:KeyboardEvent){ if(e.key==='Alt') onCancel() }
    window.addEventListener('blur',onCancel)
    window.addEventListener('resize',onCancel)
    return ()=>{
      window.removeEventListener('keydown',key,true)
      window.removeEventListener('keyup',release,true)
      window.removeEventListener('blur',onCancel)
      window.removeEventListener('resize',onCancel)
    }
  },[onCancel])
  function sample(e:PointerEvent) {
    if (!scene || !badge.current || !preview.current) return
    const {ctx,scale,bounds} = scene
    const x = Math.floor((e.clientX-bounds.x)*scale)
    const y = Math.floor((e.clientY-bounds.y)*scale)
    if(x<0 || y<0 || x>=ctx.canvas.width || y>=ctx.canvas.height) return
    const rgb = ctx.getImageData(x,y,1,1).data
    const color = '#'+Array.from(rgb.slice(0,3),n=>n.toString(16).padStart(2,'0')).join('')
    const lens = preview.current.getContext('2d')!
    lens.clearRect(0,0,11,11)
    lens.drawImage(ctx.canvas,x-5,y-5,11,11,0,0,11,11)
    const node = badge.current
    node.hidden = false
    node.style.left = (e.clientX+112<innerWidth?e.clientX+16:e.clientX-108)+'px'
    node.style.top = (e.clientY+139<innerHeight?e.clientY+12:e.clientY-132)+'px'
    node.style.borderColor = color
    node.querySelector('output')!.textContent = color
    return color
  }
  return createPortal(
    <div className="excalidraw-eye-dropper-backdrop plait-board-attached" style={{cursor}}
      data-ready={!!scene} onPointerMove={sample}
      onPointerDown={e=>{e.preventDefault();e.stopPropagation();if (e.button!==0) onCancel();else sample(e)}}
      onPointerCancel={onCancel} onContextMenu={e=>e.preventDefault()}
      onPointerUp={e=>{
        e.stopPropagation()
        const color = sample(e)
        if(color && e.button===0) onSelect(color)
        if ((color && !e.altKey) || failed) onCancel()
      }}>
      <div className="excalidraw-eye-dropper-preview" ref={badge} hidden>
        <canvas ref={preview} width={11} height={11}/><output/>
      </div>
      <div role="status">{failed?'无法读取画布，请点击返回后使用系统取色器':scene?'点击取色 · Esc 取消':'正在读取画布…'}</div>
    </div>,document.body)
}
