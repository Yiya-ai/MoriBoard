import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { PlaitBoard, PlaitHistoryBoard, Transforms, type PlaitElement, type Point } from '@plait/core'
import './imageTools.css'

type Props = { board: PlaitBoard; element: PlaitElement }
type Crop = { left:number; top:number; right:number; bottom:number }
type Tool = 'crop'|'horizontal'|'vertical'
const labels = {crop:'裁剪图片',horizontal:'水平翻转',vertical:'垂直翻转'}
const paths = {
  crop:'M6 3v15h15M3 6h15v15',
  horizontal:'M12 3v18M3 18h6V6L3 18ZM21 18h-6V6l6 12Z',
  vertical:'M3 12h18M6 3v6h12L6 3ZM6 21v-6h12L6 21Z',
}
const handles = {nw:'左上',ne:'右上',se:'右下',sw:'左下',n:'上',s:'下',e:'右',w:'左'}
const clamp = (n:number,min:number,max:number)=>Math.max(min,Math.min(n,max))

// Keep the cropped pixels exactly where they were, including on rotated images.
function cropPoints(element:PlaitElement, box:Crop, width:number, height:number): Point[] {
  const [[x,y],[u,v]] = element.points!
  const w=u-x, h=v-y, angle=element.angle??0
  const dx=w*((box.left+box.right)/(2*width)-.5)
  const dy=h*((box.top+box.bottom)/(2*height)-.5)
  const cx=x+w/2+dx*Math.cos(angle)-dy*Math.sin(angle)
  const cy=y+h/2+dx*Math.sin(angle)+dy*Math.cos(angle)
  const halfW=w*(box.right-box.left)/(2*width), halfH=h*(box.bottom-box.top)/(2*height)
  return [[cx-halfW,cy-halfH],[cx+halfW,cy+halfH]]
}

function CropDialog({board,element,tool,close}:Props & {tool:Tool;close:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null)
  const image=useRef<HTMLImageElement>(null)
  const drag=useRef<{id:number;x:number;y:number;handle:string;start:Crop}|null>(null)
  const [flipX,setFlipX]=useState(tool==='horizontal')
  const [flipY,setFlipY]=useState(tool==='vertical')
  const [crop,setCrop]=useState<Crop|null>(null)
  const [error,setError]=useState('')
  const width=image.current?.naturalWidth||1
  const height=image.current?.naturalHeight||1
  useEffect(()=>{
    const node=dialog.current!
    node.showModal()
    function keys(e:KeyboardEvent) {
      if (e.key==='Escape') {e.preventDefault(); close()}
      e.stopPropagation()
    }
    // Touch browsers can suppress the first compatibility click after dragging
    // a crop handle. Activate a tap released on the same button exactly once.
    function tap(e:TouchEvent) {
      const button=(e.target as Element).closest('button')
      const point=e.changedTouches[0]
      if (!button || !point || e.touches.length || !e.cancelable ||
          !button.contains(document.elementFromPoint(point.clientX,point.clientY))) return
      e.preventDefault()
      button.click()
    }
    node.addEventListener('touchend',tap,{passive:false})
    window.addEventListener('keydown',keys,true)
    window.addEventListener('keyup',keys,true)
    return ()=>{
      node.removeEventListener('touchend',tap)
      window.removeEventListener('keydown',keys,true)
      window.removeEventListener('keyup',keys,true)
      node.close()
    }
  },[close])

  function reset() {
    if (image.current?.naturalWidth) {
      setCrop({left:0,top:0,right:image.current.naturalWidth,bottom:image.current.naturalHeight})
      setFlipX(false)
      setFlipY(false)
      setError('')
    }
  }
  function down(e:ReactPointerEvent<HTMLDivElement>) {
    if (!crop || e.button!==0 || drag.current) return
    const handle=(e.target as HTMLElement).dataset.handle||'move'
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current={handle,start:crop,x:e.clientX,y:e.clientY,id:e.pointerId}
    e.preventDefault()
  }
  function move(e:ReactPointerEvent<HTMLDivElement>) {
    const d=drag.current
    if (!d || d.id!==e.pointerId) return
    const bounds=e.currentTarget.getBoundingClientRect()
    const dx=Math.round((e.clientX-d.x)*width/bounds.width)
    const dy=Math.round((e.clientY-d.y)*height/bounds.height)
    const {left,right,top,bottom}=d.start
    if (d.handle==='move') {
      const x=clamp(dx,-left,width-right), y=clamp(dy,-top,height-bottom)
      setCrop({left:left+x,right:right+x,top:top+y,bottom:bottom+y})
    } else {
      const minW=Math.min(width,Math.ceil(36*width/bounds.width))
      const minH=Math.min(height,Math.ceil(36*height/bounds.height))
      setCrop({
        left:d.handle.includes('w')?clamp(left+dx,0,right-minW):left,
        right:d.handle.includes('e')?clamp(right+dx,left+minW,width):right,
        top:d.handle.includes('n')?clamp(top+dy,0,bottom-minH):top,
        bottom:d.handle.includes('s')?clamp(bottom+dy,top+minH,height):bottom,
      })
    }
  }
  function save() {
    const img=image.current
    if (!crop || !img) return
    const node=board.children.find(item=>item.id===element.id)
    if (!node || node.url!==img.src || node.locked || PlaitBoard.isReadonly(board)) {
      setError('图片已变更或不可编辑，请关闭后重试')
      return
    }
    const w=crop.right-crop.left, h=crop.bottom-crop.top
    if (w===width && h===height && !flipX && !flipY) return close()
    const canvas=document.createElement('canvas')
    try {
      canvas.width=w
      canvas.height=h
      const ctx=canvas.getContext('2d')
      if (!ctx) throw Error()
      ctx.translate(flipX?w:0,flipY?h:0)
      ctx.scale(flipX?-1:1,flipY?-1:1)
      ctx.drawImage(img,flipX?width-crop.right:crop.left,flipY?height-crop.bottom:crop.top,w,h,0,0,w,h)
      const url=canvas.toDataURL('image/png')
      if (!url.startsWith('data:image/png;base64,') || url.length>32_000_000) {
        setError('结果图片过大，请缩小裁剪范围')
        return
      }
      const points=cropPoints(node,crop,width,height)
      PlaitHistoryBoard.withNewBatch(board,()=>Transforms.setNode(board,{url,points},PlaitBoard.findPath(board,node)))
      close()
    } catch {
      setError('无法处理图片，请尝试尺寸更小的静态图片')
    } finally {
      canvas.width=canvas.height=0
    }
  }
  return createPortal(<div className="ex-properties plait-board-attached image-editor-portal">
    <dialog ref={dialog} role="dialog" aria-modal="true" aria-label="编辑图片" className="image-editor"
      onCancel={e=>{e.preventDefault();close()}} onMouseDown={e=>e.stopPropagation()}
      onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
      <header><strong>编辑图片</strong>
        {crop && <output>{crop.right-crop.left} × {crop.bottom-crop.top} px</output>}
      </header>
      <div className="image-editor-stage">
        <div className="image-editor-source" style={{width:'min(74vw, 720px, '+(height?50*width/height:50)+'dvh)'}}
          onPointerDown={down} onPointerMove={move}
          onLostPointerCapture={e=>{if (drag.current?.id===e.pointerId) drag.current=null}}>
          <img alt="图片预览" draggable={false} src={element.url} ref={image}
            style={{transform:'scale('+(flipX?-1:1)+','+(flipY?-1:1)+')',visibility:crop?'visible':'hidden'}}
            onLoad={e=>{
              const {naturalWidth:w,naturalHeight:h}=e.currentTarget
              if (!w || !h || w>8192 || h>8192 || w*h>16_000_000) {
                setError('图片超出 1600 万像素或单边 8192 像素的编辑上限')
                return
              }
              setCrop({left:0,top:0,right:w,bottom:h})
            }} onError={()=>setError('图片无法读取')}/>
          {crop && <div className="image-editor-frame" style={{
            left:crop.left/width*100+'%',top:crop.top/height*100+'%',
            width:(crop.right-crop.left)/width*100+'%',height:(crop.bottom-crop.top)/height*100+'%'
          }}>
            {Object.entries(handles).map(([key,label])=>
              <span key={key} data-handle={key} aria-label={'裁剪'+label+'边界'} />)}
          </div>}
        </div>
      </div>
      {error ? <p role="alert">{error}</p> : <p className="image-editor-help">拖动边缘裁剪，拖动框内移动选区。保存为静态 PNG。</p>}
      <footer>
        <button type="button" disabled={!crop} aria-pressed={flipX} onClick={()=>setFlipX(!flipX)}>水平翻转</button>
        <button type="button" disabled={!crop} aria-pressed={flipY} onClick={()=>setFlipY(!flipY)}>垂直翻转</button>
        <button type="button" disabled={!crop} onClick={reset}>重置</button>
        <span/>
        <button type="button" onClick={close}>取消</button>
        <button type="button" className="save-image" disabled={!crop} onClick={save}>保存</button>
      </footer>
    </dialog>
  </div>,document.body)
}

export function ImageTools({board,element}:Props) {
  const [tool,setTool]=useState<Tool|null>(null)
  const close=useCallback(()=>setTool(null),[])
  if (element.type!=='image' || element.locked || !element.points ||
      !/^data:image\/(?:png|jpe?g|webp|avif|bmp);base64,/i.test(element.url) || element.url.length>32_000_000) return null
  return <fieldset><legend>图片</legend>
    <div className="buttonList">
      {(Object.keys(labels) as Tool[]).map(key=>
        <button key={key} type="button" className="ex-option" aria-label={labels[key]} title={labels[key]} onClick={()=>setTool(key)}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round"><path d={paths[key]}/></svg>
        </button>)}
    </div>
    {tool && <CropDialog key={element.id} board={board} element={element} tool={tool} close={close}/>}
  </fieldset>
}
