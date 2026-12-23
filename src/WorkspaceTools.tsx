import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { BoardTransforms, getViewportOrigination, type PlaitBoard, type PlaitElement } from '@plait/core'
import { MindElement } from '@plait/mind'
import { LaserPointer } from '../packages/drawnix/src/plugins/freehand/laser-pointer/state'
import { Icon } from './icons'

// Reuse the upstream outline renderer for the fading, screen-local trail.
// It never creates Plait elements or enters history.
export function Laser({close}:{close:()=>void}) {
  const surface=useRef<SVGSVGElement>(null)
  useEffect(()=>{
    const svg=surface.current!
    const path=svg.querySelector('path')!
    const dot=svg.querySelector('circle')!
    let points:{x:number;y:number;time:number}[]=[]
    let owner:number|undefined
    let frame=0
    const duration=650
    function draw(){
      frame=0
      const now=performance.now()
      points=points.filter(p=>now-p.time<duration)
      if(!points.length) {
        path.removeAttribute('d')
        if(owner===undefined)dot.setAttribute('r','0')
        return
      }
      const outline=new LaserPointer({size:5,streamline:.25,simplify:0,sizeMapping:s=>Math.max(.05,s.pressure)})
      for(const p of points)outline.addPoint([p.x,p.y,1-(now-p.time)/duration])
      const edges=outline.getStrokeOutline()
      path.setAttribute('d',edges.length?'M'+edges.map(([x,y])=>x+','+y).join('L')+'Z':'')
      if(owner===undefined)dot.setAttribute('r',String(4*(1-(now-points[points.length-1].time)/duration)))
      frame=requestAnimationFrame(draw)
    }
    function sample(e:globalThis.PointerEvent){
      if(e.pointerId!==owner)return
      dot.setAttribute('cx',String(e.clientX))
      dot.setAttribute('cy',String(e.clientY))
      dot.setAttribute('r','4')
      points.push({x:e.clientX,y:e.clientY,time:performance.now()})
      if(!frame)frame=requestAnimationFrame(draw)
    }
    svg.onpointerdown=e=>{
      if(owner!==undefined || e.button!==0)return
      owner=e.pointerId
      svg.setPointerCapture(owner)
      points=[]
      sample(e)
    }
    svg.onpointermove=sample
    svg.onlostpointercapture=e=>{if(owner===e.pointerId){owner=undefined;if(!frame)draw()}}
    return ()=>{
      cancelAnimationFrame(frame)
      svg.onpointermove=svg.onpointerdown=svg.onlostpointercapture=null
    }
  },[])
  return <div className="mori-laser plait-board-attached">
    <svg ref={surface} aria-label="激光笔演示区"><path/><circle r="0"/></svg>
    <button onClick={close} aria-label="退出激光笔"><Icon name="laser"/>激光笔<Icon name="close" size={15}/></button>
  </div>
}

type View={x:number;y:number;width:number;height:number}
function fitMap(view:View,items:View[]) {
  let left=view.x,top=view.y,right=left+view.width,bottom=top+view.height
  for(const r of items){
    left=Math.min(left,r.x)
    top=Math.min(top,r.y)
    right=Math.max(right,r.x+r.width)
    bottom=Math.max(bottom,r.y+r.height)
  }
  const scale=Math.min(176/(right-left),96/(bottom-top))
  return {left:(right+left-192/scale)/2,top:(bottom+top-112/scale)/2,scale}
}
export function Overview({board,close}:{board:PlaitBoard;close:()=>void}){
  const [,refresh]=useState(0)
  const drag=useRef<ReturnType<typeof fitMap>|null>(null)
  useEffect(()=>{
    const resize=()=>refresh(n=>n+1)
    window.addEventListener('resize',resize)
    return ()=>window.removeEventListener('resize',resize)
  },[])
  const elements=board.children
  const items=useMemo(()=>{
    type Marker=View & {id:string;color:string;parent?:View}
    const markers:Marker[]=[]
    function add(element:PlaitElement,parent?:Marker) {
      if(element.type==='group')return
      const mind=MindElement.isMindElement(board,element)
      if(mind && !MindElement.getNode(element))return
      const rect=board.getRectangle(element)
      if(!rect || ![rect.x,rect.y,rect.width,rect.height].every(Number.isFinite))return
      const color=element.strokeColor || element.fill || parent?.color || '#817ac9'
      const marker={...rect,id:element.id,color,parent}
      markers.push(marker)
      if(mind && !element.isCollapsed)for(const child of element.children)add(child,marker)
    }
    for (const element of elements)add(element)
    return markers
  },[elements,board])
  const [x,y]=getViewportOrigination(board)??[0,0]
  const zoom=board.viewport.zoom
  const view={x,y,width:innerWidth/zoom,height:innerHeight/zoom}
  // Freeze the map transform under the finger for the duration of a drag.
  const fit=drag.current??fitMap(view,items)
  const {left,top,scale}=fit
  function navigate(e:PointerEvent<SVGSVGElement>){
    if(!drag.current||!e.currentTarget.hasPointerCapture(e.pointerId))return
    const box=e.currentTarget.getBoundingClientRect()
    const x=left+192*(e.clientX-box.left)/box.width/scale
    const y=top+112*(e.clientY-box.top)/box.height/scale
    BoardTransforms.updateViewport(board,[x-view.width/2,y-view.height/2],zoom)
  }
  return <aside className="overview dock" aria-label="画布缩略图">
    <header><Icon name="map" size={16}/><span>{items.length} 个对象</span>
      <button aria-label="缩略图适应全部" title="适应全部" disabled={!items.length} onClick={()=>BoardTransforms.fitViewport(board)}><Icon name="fit" size={15}/></button>
      <button aria-label="关闭缩略图" onClick={close}><Icon name="close" size={15}/></button>
    </header>
    <svg viewBox="0 0 192 112" aria-label="点击或拖动定位画布"
      onPointerDown={e=>{if(!e.isPrimary||e.button!==0)return;drag.current=fit;e.currentTarget.setPointerCapture(e.pointerId);navigate(e)}}
      onPointerMove={navigate} onLostPointerCapture={()=>{drag.current=null;refresh(n=>n+1)}}>
      {items.map(r=>r.parent && <line key={'link'+r.id} stroke="#8a85c4" opacity=".6" strokeWidth=".9"
        x1={(r.parent.x+r.parent.width/2-left)*scale} y1={(r.parent.y+r.parent.height/2-top)*scale}
        x2={(r.x+r.width/2-left)*scale} y2={(r.y+r.height/2-top)*scale}/>)}
      {items.map(r=><rect key={r.id} x={(r.x-left)*scale} y={(r.y-top)*scale} rx="1"
        width={Math.max(1,r.width*scale)} height={Math.max(1,r.height*scale)}
        fill={/^#[0-9a-f]{6}$/i.test(r.color)?r.color:'#77728e'} opacity=".55"/>)}
      <rect x={(x-left)*scale} y={(y-top)*scale} width={view.width*scale} height={view.height*scale}
        stroke="#6965db" strokeWidth="1.5" rx="2" fill="#6965db18"/>
    </svg>
  </aside>
}
