import { preferences } from '../../../../../src/profile.ts'
import type { Point } from '@plait/core';
import type { Nib } from './nibs';

export type PenEngine = Nib | 'excalidraw' | 'classic';
export type Tip = { start: number; end: number; sharpness: number; sensitivity: number };

// Taper distances are relative to nib width. Each pen keeps its own response.
const profiles: Record<PenEngine, [number,number,number,number]> = {
  excalidraw: [0.18,0.34,0.48,0.5], classic: [0.22,0.32,0.45,0.5],
  ballpoint: [0.08,0.12,0.2,0.42], fountain: [0.26,0.54,0.68,0.56],
  brush: [0.34,0.72,0.88,0.65], pencil: [0.15,0.29,0.51,0.59],
  marker: [0.1,0.16,0.23,0.45], highlighter: [0.06,0.1,0.18,0.4],
};

export function tipDefaults(engine: PenEngine): Tip {
  const [start,end,sharpness,sensitivity] = profiles[engine];
  return { start,end,sharpness,sensitivity };
}

export function normalizeTip(value: unknown): Tip | undefined {
  if (!value || typeof value !== 'object') return;
  const {start,end,sharpness,sensitivity} = value as Tip;
  if (![start,end,sharpness,sensitivity].every(v=>Number.isFinite(v) && v>=0 && v<=1)) return;
  return {start,end,sharpness,sensitivity};
}

export function readTip(engine: PenEngine) {
  try {
    return normalizeTip(JSON.parse(preferences.getItem('mori-tip-'+engine) || 'null'));
  } catch { return undefined; }
}

// Sensitivity changes the input curve. Thinning separately sets the available
// width range. Keep the raw samples for interchange, including pressure at lift.
export function respond(samples: number[], sensitivity: number, finished: boolean) {
  const gamma = 2 ** (2 * (0.5-sensitivity));
  const last = samples.length-1;
  return samples.map((p,i)=>{
    const value = finished && i===last && p===0 && i ? samples[i-1] : p;
    return Math.max(0,Math.min(1,value)) ** gamma;
  });
}

export function tipEnvelope(tip: Tip, points: Point[], width: number, live=false) {
  // Measure only until even the longest ramp fits. Do not let the two
  // ends overlap on a short hook or turn a dot into a needle.
  const scale = Math.max(4, width*4);
  let length=0;
  for(let i=1;i<points.length && length<scale*2.5;i++){
    length+=Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);
  }
  const limit=length<1.5 ? 0 : length*0.4;
  // On fast strokes a whole ramp can fit between consecutive samples.
  // Also vary the endpoint radius, continuously approaching a round cap
  // as the requested taper approaches zero.
  const edge=(amount:number)=>{
    const depth=tip.sharpness*Math.sqrt(amount);
    return {
      taper:Math.min(limit,scale*amount),
      easing:(t:number)=>1-depth*(1-Math.min(1,t)**(0.55+tip.sharpness)),
    };
  };
  return {start:edge(tip.start),end:edge(live ? 0 : tip.end)};
}

// Round classic strokes and chisel nibs have their own outline generators.
export function taperedSweep(points:Point[], widths:number[], tip?:Tip, width=1, live=false) {
  if(!tip || !tip.sharpness || points.length<2) return {points,widths};
  const {start,end}=tipEnvelope(tip,points,width,live);
  const path=points.slice(), sizes=widths.slice();
  // Insert a vertex at the end of each ramp. Even a straight highlighter
  // stroke with just two samples needs a full-width middle.
  function ramp(i:number, step:number, edge:typeof start) {
    let d=0;
    while(i>=0 && i<path.length && d<edge.taper) {
      const current=path[i], next=path[i+step], base=sizes[i];
      sizes[i]*=Math.max(0.035,edge.easing(d/edge.taper));
      if(!next) break;
      const dx=next[0]-current[0],dy=next[1]-current[1];
      const segment=Math.hypot(dx,dy);
      if(d+segment>edge.taper){
        const t=(edge.taper-d)/segment;
        const at=step===1 ? i+1 : i;
        path.splice(at,0,[current[0]+dx*t,current[1]+dy*t]);
        sizes.splice(at,0,base+(sizes[i+step]-base)*t);
        break;
      }
      d+=segment;
      i+=step;
    }
  }
  ramp(0,1,start);
  ramp(path.length-1,-1,end);
  return {points:path,widths:sizes};
}
