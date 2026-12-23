import type {PlaitBoard, PlaitElement, Point} from '@plait/core'

// Excalidraw 9743fa54 packages/math/src/point.ts, pointRotateRads (MIT).
// Keep geometry in unscaled board coordinates, including clipboard fragments.
export function rotate([x,y]:Point,[cx,cy]:Point,angle:number):Point {
  if(!angle)return [x,y]
  const c=Math.cos(angle),s=Math.sin(angle)
  return [(x-cx)*c-(y-cy)*s+cx,(x-cx)*s+(y-cy)*c+cy]
}
export function center(e:PlaitElement):Point {
  const [a,b]=e.points!
  return [(a[0]+b[0])/2,(a[1]+b[1])/2]
}
export function corners(item:PlaitElement):Point[]{
  const [[x,y],[u,v]]=item.points!
  const a=Math.min(x,u),b=Math.min(y,v),w=Math.abs(u-x),h=Math.abs(v-y)
  const rect:Point[]=[[a,b],[a+w,b],[a+w,b+h],[a,b+h]]
  const pivot=center(item)
  return rect.map(p=>rotate(p,pivot,item.angle||0))
}
export function inFrame(frame:PlaitElement,p:Point){
  const [x,y]=rotate(p,center(frame),-(frame.angle??0))
  const [a,b]=frame.points!
  return x>=Math.min(a[0],b[0])-.001 && x<=Math.max(a[0],b[0])+.001 &&
    y>=Math.min(a[1],b[1])-.001 && y<=Math.max(a[1],b[1])+.001
}
export function ancestors(elements:PlaitElement[],item:PlaitElement,byId?:Map<string,PlaitElement>){
  const chain:PlaitElement[]=[]
  let id=item.moriFrameId
  if(!id)return chain
  const seen=new Set([item.id])
  while(id&&!seen.has(id)){
    const parent=byId?byId.get(id):elements.find(e=>e.id===id)
    if(!parent?.moriFrame||parent.points?.length!==2)break
    seen.add(id)
    chain.push(parent)
    id=parent.moriFrameId
  }
  return chain
}
export function descendants(board:PlaitBoard,frameId:string):PlaitElement[]{
  const tree=new Map<string,PlaitElement[]>()
  for(const e of board.children){
    if(!e.moriFrameId)continue
    const children=tree.get(e.moriFrameId)??[]
    children.push(e)
    tree.set(e.moriFrameId,children)
  }
  const seen=new Set([frameId])
  const result:PlaitElement[]=[]
  const visit=(id:string)=>{
    for(const e of tree.get(id)??[]){
      if(seen.has(e.id))continue
      seen.add(e.id)
      result.push(e)
    }
  }
  visit(frameId)
  for(let i=0;i<result.length;i++)if(result[i].moriFrame)visit(result[i].id)
  return result
}
export function visibleAt(board:PlaitBoard,e:PlaitElement,p:Point){
  return !e.moriFrameId || ancestors(board.children,e).every(f=>!f.moriFrame.clip||inFrame(f,p))
}

// Sutherland-Hodgman intersection of convex polygons. Screen space has +Y down.
// Use one clip polygon per object so nested clips also survive SVG serialization.
export function intersect(subject:Point[],clip:Point[]):Point[]{
  if(clip.length<3)return []
  let result=subject
  for(let i=0;i<clip.length && result.length;i++){
    const [x,y]=clip[i], [u,v]=clip[(i+1)%clip.length]
    const side=([a,b]:Point)=>(u-x)*(b-y)-(v-y)*(a-x)
    const input=result
    result=[]
    let prev=input[input.length-1],d=side(prev)
    for(const point of input){
      const next=side(point)
      if((d>=0)!==(next>=0)){
        const t=d/(d-next)
        result.push([prev[0]+t*(point[0]-prev[0]),prev[1]+t*(point[1]-prev[1])])
      }
      if(next>=0)result.push(point)
      prev=point
      d=next
    }
  }
  return result
}
export function clipPolygon(elements:PlaitElement[],item:PlaitElement,parents=ancestors(elements,item)):Point[]|null {
  let result:Point[]|null=null
  for(const f of parents){
    if(!f.moriFrame.clip)continue
    const polygon=corners(f)
    result=result?intersect(result,polygon):polygon
    if(result.length<3)return []
  }
  return result
}
