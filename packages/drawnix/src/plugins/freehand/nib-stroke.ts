import type { Point } from '@plait/core';
import { inkOutline, getSvgPathFromStroke } from './excalidraw-stroke';
import { taperedSweep, tipEnvelope, type Tip } from './tip';
import { normalizeDynamics } from './dynamics';
import type { Freehand } from './type';
import type { Nib } from './nibs';

const round = (x: number) => Math.round(x * 100) / 100;
const xy = (x: number,y: number) => round(x) + ' ' + round(y);

// Filter across neighbours without delaying either endpoint. This keeps the
// cursor and the last pixel together, even at low sampling rates.
function centerline(points: Point[], amount: number) {
  return points.map(([x,y], i): Point => {
    if (!i || i === points.length - 1) return [x,y];
    const [a,b] = points[i - 1], [c,d] = points[i + 1];
    const k = amount * Math.min(0.32, 2 / (1 + Math.hypot(a+c-2*x,b+d-2*y)));
    return [x + (a+c-2*x)*k, y + (b+d-2*y)*k];
  });
}

function spine(points: Point[]) {
  const [x,y] = points[0];
  let d = 'M' + xy(x,y);
  for (let i=1; i<points.length-1; i++) {
    const [a,b] = points[i], [c,e] = points[i+1];
    d += 'Q' + xy(a,b) + ' ' + xy((a+c)/2,(b+e)/2);
  }
  const last = points[points.length - 1];
  return d + 'L' + xy(last[0],last[1]);
}

// Sweep a slanted felt tip. Give each quadrilateral the same winding so
// reversing direction cannot punch transparent holes through previous ink.
function chisel(points: Point[], widths: number[]) {
  const corner = (i: number, side: number) => {
    const [x,y] = points[i], r = widths[i] * side / 2;
    return xy(x - r * 0.48, y + r * 0.88);
  };
  let d = '';
  for (let i=1; i<points.length; i++) {
    const [a,b] = points[i-1], [x,y] = points[i];
    const sign = (x-a)*0.88 + (y-b)*0.48 < 0 ? -1 : 1;
    d += 'M'+corner(i-1,-sign)+'L'+corner(i,-sign)+'L'+corner(i,sign)+'L'+corner(i-1,sign)+'Z';
  }
  return d;
}

export function drawNib(group: SVGGElement, element: Freehand, nib: Nib, color: string, width: number, tip?:Tip, live=false) {
  if (!element.points.length) return;
  group.setAttribute('data-mori-nib', nib);
  const { streamline, smoothing, thinning } = normalizeDynamics(false,element.moriDynamics);
  const adaptive = element.moriInkVersion === 2 && element.moriAdaptiveInk === true;
  const points = adaptive ? element.points : centerline(element.points, streamline);
  const variable = element.moriPressure !== 'constant';
  const raw = variable && element.pressures?.length === points.length ? element.pressures : undefined;
  const path = (d: string, weight = 0, alpha = 1) => {
    const p = document.createElementNS('http://www.w3.org/2000/svg','path');
    p.setAttribute('d', d);
    p.setAttribute('fill', weight ? 'none' : color);
    p.setAttribute('stroke', weight ? color : 'none');
    if (weight) {
      p.setAttribute('stroke-width', String(weight));
      p.setAttribute('stroke-linecap', 'round');
      p.setAttribute('stroke-linejoin', 'round');
    }
    if (alpha < 1) p.setAttribute('opacity',String(alpha));
    group.appendChild(p);
    return p;
  };
  const [x,y] = points[0];
  const dot = points.length < 3 && (!points[1] || Math.hypot(points[1][0]-x,points[1][1]-y) < 0.001);
  const filtered = adaptive ? points : centerline(points, smoothing);
  let main: SVGPathElement;
  if (dot) {
    main = path('M'+xy(x,y)+'h0.01', width * (raw ? 0.55+raw[0] : 1));
  } else if (nib === 'ballpoint' && element.moriPattern) {
    main = path(spine(filtered),width);
    main.setAttribute('stroke-dasharray', element.moriPattern === 'dotted'
      ? '0.01 ' + width * 2.4 : width * 3.3 + ' ' + width * 2.2);
  } else if (nib === 'marker' || (nib === 'highlighter' && variable)) {
    const widths = filtered.map((_,i) => width * (1 + thinning * ((raw?.[i] ?? 0.5) - 0.5)));
    const sweep = taperedSweep(filtered,widths,tip,width,live);
    main = path(chisel(sweep.points,sweep.widths));
    // The short axis leaves a narrow mark even along the exact nib angle.
    path(spine(filtered),width * 0.24);
  } else if (nib === 'highlighter' || (nib === 'ballpoint' && !variable)) {
    main = path(spine(filtered),width);
  } else {
    const input = points.map(([a,b],i) => {
      const [c,d] = points[Math.max(0,i-1)], [e,f] = points[Math.min(i+1,points.length-1)];
      const length = Math.hypot(e-c,f-d);
      const pressure = raw?.[i] ?? (0.32 + 0.32 / (1 + length / 14));
      // The downstroke of a fountain nib is wider than its cross-stroke.
      const tilt = nib === 'fountain' ? Math.abs((f-d)*0.82+(e-c)*0.57) / (length || 1) : 0;
      return [a,b,nib === 'fountain' ? pressure * 0.7 + tilt * 0.38 : pressure];
    });
    const brush = nib === 'brush';
    const outline = inkOutline(input, {
      size:width * (brush ? 1.85 : nib === 'fountain' ? 1.32 : 1),
      simulatePressure:false, thinning:variable ? thinning : 0,
      smoothing, streamline:streamline * 0.55, last:true,
      start:{ taper:brush && variable ? width * 0.9 : 0 },
      end:{ taper:brush && variable ? width * 2.6 : 0 },
      ...(tip ? tipEnvelope(tip,points,width,live) : {}),
    },adaptive);
    main = path(getSvgPathFromStroke(outline),0,nib === 'pencil' ? 0.38 : 1);
    if (nib === 'pencil') {
      // Deterministic broken graphite strands, stable through zoom and undo.
      for (let k=0; k<3; k++) {
        const strand = filtered.map(([a,b],i): Point => {
          const offset = ((i*37+k*11)%17 / 17 - 0.5) * width * 0.45;
          return [a+offset,b+(k-1)*width*0.37-offset];
        });
        path(spine(strand),width * 0.23,0.37).setAttribute('stroke-dasharray', (1.8+k)+' 0.65');
      }
    }
  }
  if (raw) main.setAttribute('data-pen-stroke','true');
  if (!variable) main.setAttribute('data-mori-pressure','constant');
}
