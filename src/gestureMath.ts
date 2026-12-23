import type {Point} from '@plait/core'
import {classify, extractFeatures, getBoundsFromPoints, resample, RESAMPLE_N,
  CLOSED_GAP_MAX_RATIO, RECOGNITION_MIN_SCREEN_SIZE} from '../packages/excalidraw/recognition.ts'

// Excalidraw (MIT, 9743fa54), packages/math/src/polygon.ts
// polygonIncludesPointNonZero. A second loop in the same direction stays selected.
export function inside([x,y]:Point, polygon:Point[]) {
  let winding=0
  for(let i=0;i<polygon.length;i++){
    const [xi,yi]=polygon[i], [xj,yj]=polygon[(i+1)%polygon.length]
    const cross=(xj-xi)*(y-yi)-(x-xi)*(yj-yi)
    if(yi<=y && yj>y && cross>0)winding++
    if(yi>y && yj<=y && cross<0)winding--
  }
  return winding!==0
}

export const distance=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1])

export type GestureFit={
  type:'rectangle'|'diamond'|'ellipse'|'line'|'arrow'
  points:[Point,Point]
  angle:number
}

// Excalidraw compares fixed axes. Compare its three prototypes in a rotated
// local basis, then return the unrotated Plait bounds plus the actual angle.
function project(points:Point[],angle:number){
  const c=Math.cos(angle),s=Math.sin(angle)
  return points.map(([x,y]):Point=>[x*c+y*s,y*c-x*s])
}
function fitClosed(raw:Point[],preferred:string):GestureFit|undefined{
  const pts=resample(raw,RESAMPLE_N)
  // Preserve sparse corners which the equal-distance samples may miss.
  const support=raw.length<=128?raw:resample(raw,128)
  let best=Infinity,angle=0
  let shape:GestureFit['type']='rectangle'
  const types=['rectangle','ellipse','diamond'] as const
  function score(degrees:number){
    const radians=degrees*Math.PI/180
    const local=project(pts,radians)
    const [x,y,u,v]=getBoundsFromPoints(project(support,radians))
    if(Math.min(u-x,v-y)<8)return
    const errors=[0,0,0]
    for(const [a,b] of local){
      const dx=Math.abs(2*(a-x)/(u-x)-1),dy=Math.abs(2*(b-y)/(v-y)-1)
      errors[0]+=Math.abs(Math.max(dx,dy)-1)
      errors[1]+=Math.abs(Math.hypot(dx,dy)-1)
      errors[2]+=Math.abs(dx+dy-1)
    }
    types.forEach((type,i)=>{
      // Exact squares have two equivalent representations. As in Excalidraw,
      // prefer the one closest to the horizontal/vertical axes.
      const error=errors[i]/pts.length+Math.abs(degrees)*0.0001+(type===preferred?0:0.0005)
      if(error<best){best=error;angle=radians;shape=type}
    })
  }
  for(let a=-45;a<=45;a+=3)score(a)
  const coarse=angle*180/Math.PI
  for(let i=-12;i<=12;i++)score(coarse+i/8)
  if(best>0.135)return
  if(Math.abs(angle)<0.006)angle=0
  const [x,y,u,v]=getBoundsFromPoints(project(raw,angle))
  const [[cx,cy]]=project([[(x+u)/2,(y+v)/2]],-angle)
  const w=(u-x)/2,h=(v-y)/2
  return {type:shape,angle,points:[[cx-w,cy-h],[cx+w,cy+h]]}
}

// Resolve the tip from the actual stroke instead of a screen-aligned corner.
// Retracing a small arrowhead can fall below the upstream skew threshold.
function linear(points:Point[],recognized:string):GestureFit|undefined{
  const start=points[0],last=points[points.length-1]
  let far=0
  for(let i=1;i<points.length;i++)if(distance(points[i],start)>distance(points[far],start))far=i
  const tip=points[far],length=distance(start,tip)
  if(length<RECOGNITION_MIN_SCREEN_SIZE)return
  const dx=(tip[0]-start[0])/length,dy=(tip[1]-start[1])/length
  let head=false
  for(let i=far+1;i<points.length;i++){
    const x=tip[0]-points[i][0],y=tip[1]-points[i][1]
    const back=x*dx+y*dy,side=Math.abs(x*dy-y*dx)
    if(back>length*.55 || side>length*.35)return
    if(back>Math.max(3,length*.025)&&side>Math.max(2,length*.018)&&side<back*2.5)head=true
  }
  if(recognized==='freedraw')return
  if(head || recognized==='arrow')return {type:'arrow',points:[start,tip],angle:0}
  return {type:'line',points:[start,last],angle:0}
}

export function fitGesture(points:Point[]):GestureFit|undefined{
  if(points.length<2)return
  const [x,y,u,v]=getBoundsFromPoints(points)
  if(Math.max(u-x,v-y)<RECOGNITION_MIN_SCREEN_SIZE)return
  const features=extractFeatures(points)
  const recognized=classify(features)
  if(features.gapRatio>CLOSED_GAP_MAX_RATIO)return linear(points,recognized)
  let length=distance(points[0],points[points.length-1])
  for(let i=1;i<points.length;i++)length+=distance(points[i-1],points[i])
  if(length>2.7*(u-x+v-y))return
  return fitClosed(points,recognized)
}
export const recognize=(points:Point[])=>fitGesture(points)?.type
