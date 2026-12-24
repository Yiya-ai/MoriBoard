import { preferences } from '../../../../../src/profile.ts'
import type { Point } from '@plait/core';

// Preferences belong to the active pen. Existing elements always use their
// own ink version, including after changes to the user's writing settings.
export function writingKey(engine: string | null) {
  return 'mori-quick-writing-' + (engine || 'excalidraw');
}

export function quickWriting(engine: string | null) {
  return preferences.getItem(writingKey(engine)) !== 'off';
}

// A symmetric filter avoids the phase lag of an additional moving average.
// Attenuate only small wobbles on a straight run. Preserve reversals, dots,
// hooks and both endpoints, including the real landing after a prediction.
export function steadyPoints(points: Point[], strength: number): Point[] {
  if (!strength || points.length < 3) return points;
  return points.map(([x,y], i): Point => {
    if (!i || i === points.length-1) return points[i];
    const [a,b]=points[i-1], [c,d]=points[i+1];
    const u=Math.hypot(x-a,y-b), v=Math.hypot(c-x,d-y);
    const dot=(x-a)*(c-x)+(y-b)*(d-y);
    if (dot<=0 || u*v<0.001) return points[i];
    // Weight by segment length to leave unevenly spaced collinear points alone.
    const dx=((a-x)*v+(c-x)*u)/(u+v), dy=((b-y)*v+(d-y)*u)/(u+v);
    const gain=strength*(dot/(u*v))*Math.min(0.75,0.85/(Math.hypot(dx,dy)+0.001));
    return [x+dx*gain,y+dy*gain];
  });
}

// Raw pressure remains untouched for editing and interchange. Do not feed the
// up event's zero into the body of the stroke. Taper by distance, not sample
// count, so sparse strokes and high-frequency Pencil samples agree.
export function writingPressure(points: Point[], input: number[], smoothing: number, width: number, finished: boolean, customTip = false) {
  const last=input.length-1;
  if (last<1) return input;
  const contact=finished && input[last]===0 ? last-1 : last;
  if (!contact) return input;
  const reach=Math.max(2, Math.min(7,width*1.6));
  const output=input.slice();
  for(let i=1;i<contact;i++){
    const a=input[i-1], b=input[i+1], p=input[i];
    const median=Math.max(Math.min(a,b), Math.min(Math.max(a,b),p));
    const k=Math.min(1,smoothing*1.6);
    output[i]=p+(median-p)*k;
  }
  // For configurable nibs, shape the outline once in the renderer.
  if (customTip) return output;
  // Bound the ramp to each end. A tap or a very short mark stays legible.
  const distance=(i:number)=>Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);
  let length=0;
  for(let i=1;i<=last && length<reach*2;i++) length+=distance(i);
  if (length<2) return output;
  const ramp=Math.min(reach,length*0.38);
  const base=input[0]===0 || input[0]===0.5 ? output[1] : input[0];
  output[0]=Math.max(0.09,base*0.76);
  if(finished){
    let travel=0;
    for(let i=last;i>0 && travel<ramp;i--){
      const weight=travel/ramp;
      const force=i>contact ? output[contact] : output[i];
      output[i]=Math.max(0.04,force*(0.24+0.76*weight));
      travel+=distance(i);
    }
  }
  return output;
}

// Render-only sampling. Use the neighbouring distances to preserve a steady
// pressure ramp even when the device batches unevenly spaced Pencil samples.
export function adaptiveSamples(points: Point[], input: number[] | undefined, smoothing: number, width: number, finished: boolean) {
  const last = points.length - 1;
  const pressure = input?.length === points.length ? input : undefined;
  const contact = finished && pressure?.[last] === 0 ? last - 1 : last;
  const line: Point[] = [];
  const forces: number[] | undefined = pressure && [];
  let outgoingGuard = 0;
  const radius = Math.max(1, Math.min(2, width * 0.6));
  let incoming = 0;
  for (let i = 0; i <= last; i++) {
    const [x,y] = points[i];
    const [a,b] = points[i-1] ?? points[i];
    const [c,d] = points[i+1] ?? points[i];
    const outgoing = Math.hypot(c-x,d-y);
    let p = pressure?.[i] ?? 0;
    if (pressure && smoothing && i && i < contact && incoming && outgoing) {
      const target = (pressure[i-1]*outgoing + pressure[i+1]*incoming)/(incoming+outgoing);
      // A genuine accent may be just one sample long. Only fully repair
      // a zero-pressure dropout flanked by two positive contact samples.
      const dropout = p === 0 && pressure[i-1] > 0 && pressure[i+1] > 0;
      const blend = dropout ? Math.min(1,smoothing*2) :
        smoothing * Math.min(0.32,Math.max(1,width)/(incoming+outgoing));
      p += blend*(target-p);
    }
    // Guard a sparse fold on both sides. Otherwise a midpoint spline can
    // cut across tens of pixels, even with the smoothing slider at zero.
    const corner = incoming > 0 && outgoing > 0 &&
      (x-a)*(c-x)+(y-b)*(d-y) < 0.55*incoming*outgoing;
    const previous = forces?.[forces.length-1] ?? 0;
    if (outgoingGuard) {
      line.push([a+(x-a)*outgoingGuard,b+(y-b)*outgoingGuard]);
      forces?.push(i > contact ? previous : previous+(p-previous)*outgoingGuard);
    }
    if (corner && incoming > radius*3) {
      const t = radius/incoming;
      line.push([x+(a-x)*t,y+(b-y)*t]);
      forces?.push(p+(previous-p)*t);
    }
    line.push(points[i]);
    forces?.push(p);
    outgoingGuard = corner && outgoing > radius*3 ? radius/outgoing : 0;
    incoming = outgoing;
  }
  return {points:line, pressures:forces};
}

type Sample = Pick<PointerEvent,'clientX'|'clientY'|'timeStamp'>;

// Preview only. Bound any extrapolation in screen pixels and in time. A
// change of direction or a pause removes the lead instead of overshooting.
export function previewLead(a:Sample,b:Sample,c:Sample,predicted?:Sample):Point | undefined {
  const dt=c.timeStamp-b.timeStamp;
  if(dt<=0 || dt>20 || b.timeStamp-a.timeStamp>24) return;
  const x=c.clientX-b.clientX, y=c.clientY-b.clientY;
  const px=b.clientX-a.clientX, py=b.clientY-a.clientY;
  const len=Math.hypot(x,y), prev=Math.hypot(px,py);
  if(len<1 || prev<1 || len/dt<0.25 || x*px+y*py<0.94*len*prev) return;
  let dx=x,dy=y;
  let lead=Math.min(2.5, len*0.55, 3*len/dt);
  if(predicted && predicted.timeStamp>c.timeStamp && predicted.timeStamp-c.timeStamp<=12) {
    dx=predicted.clientX-c.clientX;
    dy=predicted.clientY-c.clientY;
    const span=Math.hypot(dx,dy);
    if(!Number.isFinite(span) || span<0.1 || dx*x+dy*y<0.94*span*len) return;
    lead=Math.min(4,span,len*0.8);
  }
  const scale=lead/Math.hypot(dx,dy);
  return [dx*scale,dy*scale];
}
