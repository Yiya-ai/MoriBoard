import {PlaitBoard,PlaitHistoryBoard,RectangleClient,Transforms,type PlaitElement,type Point} from '@plait/core'
import {bucketFace,DEFAULT_BUCKET_FILL_OPTIONS,type SourceSegment} from '../packages/excalidraw/bucket'
import {simplify} from '../packages/excalidraw/math/pointsOnCurve'
import {ancestors,center,clipPolygon,corners,inFrame,rotate,visibleAt} from './frameGeometry'
import {isLocked} from './objectLocks'
import {uid} from './uid'
import {isHitFreehand} from '../packages/drawnix/src/plugins/freehand/utils'
import {Freehand} from '../packages/drawnix/src/plugins/freehand/type'

// Feed Excalidraw's arrangement ideal centrelines instead of sketch jitter.
// Preserve Plait's world coordinates and use the frame's convex clip planes.
function outline(e:PlaitElement):Point[]|undefined {
  if(e.type==='geometry'){
    if(e.points!.length!==2)return
    const [x,y]=center(e)
    const [a,b]=e.points![0]
    const rx=Math.abs(x-a),ry=Math.abs(y-b)
    if(['rectangle','process','roundRectangle'].includes(e.shape)){
      const p=corners(e)
      if(e.shape!=='roundRectangle'&&e.moriCorner!=='round')return [...p,p[0]]
      const r=Math.min(rx/2,ry/2,16)
      const arc:Point[]=[]
      for(let side=0;side<4;side++){
        const u=x+([0,3].includes(side)?1:-1)*(rx-r)
        const v=y+(side<2?1:-1)*(ry-r)
        for(let i=0;i<=5;i++){
          const t=(side+i/5)*Math.PI/2
          arc.push(rotate([u+Math.cos(t)*r,v+Math.sin(t)*r],[x,y],e.angle||0))
        }
      }
      return [...arc,arc[0]]
    }
    const count=['diamond','decision'].includes(e.shape)?4:e.shape==='ellipse'?
      Math.max(32,Math.min(256,Math.ceil(Math.PI*Math.sqrt(Math.max(rx,ry))))):0
    if(!count)return
    return Array.from({length:count+1},(_,i)=>{
      const t=2*Math.PI*i/count
      return rotate([x+rx*Math.cos(t),y+ry*Math.sin(t)],[x,y],e.angle||0)
    })
  }
  if(!['arrow-line','vector-line','freehand'].includes(e.type!))return
  let points=e.points!
  if(e.angle){
    const pivot=RectangleClient.getCenterPoint(RectangleClient.getRectangleByPoints(points))
    points=points.map(p=>rotate(p,pivot,e.angle!))
  }
  if(e.type==='freehand' && points.length>12 && points.length<=4096)return simplify(points,.5)
  return points
}

function clipped(a:Point,b:Point,clip:Point[]|null):[Point,Point]|undefined {
  if(!clip)return [a,b]
  if(!clip.length)return
  let lo=0,hi=1
  for(let i=0;i<clip.length;i++){
    const [x,y]=clip[i],[u,v]=clip[(i+1)%clip.length]
    const d=(u-x)*(a[1]-y)-(v-y)*(a[0]-x)
    const f=(u-x)*(b[1]-y)-(v-y)*(b[0]-x)
    if(d<0&&f<0)return
    if(d<0)lo=Math.max(lo,d/(d-f))
    if(f<0)hi=Math.min(hi,d/(d-f))
    if(lo>=hi)return
  }
  const at=(t:number):Point=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]
  return [at(lo),at(hi)]
}

// Imported paths may start at any corner and run in either direction.
// Compare each vertex in sequence so a new divider still produces a new face.
function sameLoop(a:Point[],b:Point[]){
  const close=(p:Point,q:Point)=>Math.hypot(p[0]-q[0],p[1]-q[1])<.01
  const length=(p:Point[])=>p.length-Number(close(p[0],p[p.length-1]))
  const n=length(a)
  if(n!==length(b)||n<3)return false
  for(let start=0;start<n;start++){
    if(!close(a[0],b[start]))continue
    for(const direction of [1,-1]){
      let i=1
      while(i<n&&close(a[i],b[(start+i*direction+n)%n]))i++
      if(i===n)return true
    }
  }
  return false
}

type PaintOptions={moriFill:'solid'|'hachure'|'cross-hatch';opacity:number}
export function paintRegion(board:PlaitBoard,point:Point,fill:string,options?:PaintOptions):boolean {
  if(PlaitBoard.isReadonly(board))return false
  const paintStyle={fill,moriFill:options?.moriFill??'solid',opacity:options?.opacity??1}
  const segments:SourceSegment[]=[]
  const index=new Map(board.children.map((e,i)=>[e.id,i]))
  const byId=new Map(board.children.map(e=>[e.id,e]))
  let paint=-1
  // Start with a local query as in computeBucketFillPolygon. Do not fabricate
  // edges on the search bounds — unbounded regions must stay unpainted.
  const {fallbackSearchRadius,maxBoundarySegments}=DEFAULT_BUCKET_FILL_OPTIONS
  let radius=fallbackSearchRadius*8
  const nearby=([a,b]:[Point,Point])=>Math.min(a[0],b[0])<=x+radius&&Math.max(a[0],b[0])>=x-radius&&
    Math.min(a[1],b[1])<=y+radius&&Math.max(a[1],b[1])>=y-radius
  const [x,y]=point
  for(let i=board.children.length-1;i>=0;i--){
    const e=board.children[i]
    if(!e.points||e.points.length<2||e.moriFrame||e.opacity===0)continue
    if(e.moriRegion){
      if(paint===-1&&Freehand.isFreehand(e)&&visibleAt(board,e,point)&&isHitFreehand(board,e,point)){
        if(isLocked(board,e))return false
        paint=i
      }
      continue
    }
    if(e.moriEmbed)continue
    if(e.points.length>4096){
      const box=RectangleClient.getRectangleByPoints(e.points)
      if(!e.angle&&!nearby([[box.x,box.y],[box.x+box.width,box.y+box.height]]))continue
      return false
    }
    const points=outline(e)
    if(!points)continue
    const parents=ancestors(board.children,e,byId)
    if(parents.some(f=>f.moriFrame.clip&&!inFrame(f,point)))continue
    const clip=clipPolygon(board.children,e,parents)
    for(let j=1;j<points.length;j++){
      const a=points[j-1],b=points[j]
      if(!nearby([a,b]))continue
      const segment=clipped(a,b,clip)
      if(segment)segments.push({segment,elementId:e.id})
      // Dense scenes can still have a small and simple region near the click.
      while(segments.length>maxBoundarySegments){
        if(radius<=fallbackSearchRadius)return false
        radius/=2
        let count=0
        for(const entry of segments)if(nearby(entry.segment))segments[count++]=entry
        segments.length=count
      }
    }
  }
  const region=bucketFace(segments,point)
  if(region?.points.some(([u,v])=>Math.abs(u-x)>=radius||Math.abs(v-y)>=radius))return false
  const sources=region?[...region.ids].map(id=>byId.get(id)!):[]
  if(sources.some(e=>isLocked(board,e)))return false
  if(paint!==-1){
    const existing=board.children[paint]
    // If new dividing strokes have appeared, paint only the new cell.
    const same=region && !existing.angle && sameLoop(region.points,existing.points!)
    if(!region||same){
      if(Object.entries(paintStyle).some(([key,value])=>existing[key]!==value))
        PlaitHistoryBoard.withNewBatch(board,()=>Transforms.setNode(board,paintStyle,[paint]))
      return true
    }
  }
  if(!region||!sources.length||sources.length===1&&sources[0].type==='geometry')return false
  const item:PlaitElement={
    id:uid(),type:'freehand',shape:'nibPen',moriRegion:true,points:region.points,
    strokeColor:'#00000000',strokeWidth:1,...paintStyle,
  }
  const owner=sources[0].moriFrameId
  if(owner&&sources.every(e=>e.moriFrameId===owner))item.moriFrameId=owner
  const under=Math.min(...sources.map(e=>index.get(e.id)!))
  const opaque=sources.filter(e=>e.type==='geometry' && e.fill && !['transparent','none','#00000000'].includes(e.fill))
  const layer=Math.max(under,paint+1,...opaque.map(e=>index.get(e.id)!+1))
  PlaitHistoryBoard.withNewBatch(board,()=>Transforms.insertNode(board,item,[layer]))
  return true
}
