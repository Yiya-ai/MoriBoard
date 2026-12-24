// Classic renderer restored from MoriBoard 0.3. Keep independent of the active tool preset.
import { PlaitBoard, setStrokeLinecap, type Point } from '@plait/core';
import type { Options } from 'roughjs/bin/core';
import { Freehand } from './type';
import { gaussianSmooth, getFillByElement, getStrokeColorByElement } from './utils';
import { getStrokeWidthByElement } from '@plait/draw';
import { taperedSweep, type Tip } from './tip';
import { normalizeDynamics } from './dynamics';

// Sweep a rounded nib over the smoothed centerline. Shared subpaths keep
// semi-transparent strokes from accumulating opacity at sample boundaries.
function drawPressure(points: Point[], values: number[], width: number, color: string, strength = 0.68, tip?: Tip, live=false) {
  const ns = 'http://www.w3.org/2000/svg';
  const group = document.createElementNS(ns, 'g');
  const path = document.createElementNS(ns, 'path');
  const minimum = strength === 0.68 ? 0.16 : (1 - strength) / 2;
  const base = values.map(
    (v, i) => width * (minimum + (strength * ((values[i - 1] ?? v) + 2 * v + (values[i + 1] ?? v))) / 4),
  );
  const {points:line,widths:radii} = taperedSweep(points,base,tip,width,live);
  const moves: string[] = [];
  line.forEach(([x, y], i) => {
    const r = radii[i];
    moves.push(`M${x - r} ${y}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0Z`);
    if (!i) return;
    const [a, b] = line[i - 1],
      s = radii[i - 1];
    const length = Math.hypot(x - a, y - b);
    if (length < 0.001) return;
    const nx = (b - y) / length,
      ny = (x - a) / length;
    moves.push(
      `M${a + nx * s} ${b + ny * s}L${a - nx * s} ${b - ny * s}L${x - nx * r} ${y - ny * r}L${x + nx * r} ${y + ny * r}Z`,
    );
  });
  path.setAttribute('d', moves.join(''));
  path.setAttribute('data-pen-stroke', 'true');
  path.setAttribute('fill', color);
  path.setAttribute('stroke', 'none');
  group.appendChild(path);
  return group;
}


export function drawClassic(board: PlaitBoard, element: Freehand, tip?:Tip, live=false): SVGGElement {
  const strokeWidth = getStrokeWidthByElement(element);
  const strokeColor = getStrokeColorByElement(board, element);
  const fill = getFillByElement(board, element);
  const [start, end] = element.points;
  const { smoothing, thinning } = normalizeDynamics(true, element.moriDynamics);
  const points = smoothing && element.moriInkVersion !== 2 ? gaussianSmooth(element.points, smoothing * 2, smoothing > 0.75 ? 5 : 3) : element.points;
  if (!element.pressures && (!end || (element.points.length === 2 &&
      Math.hypot(end[0] - start[0], end[1] - start[1]) < 0.001))) {
    // Rough curves need distinct vertices. Use the same round nib for taps.
    const dot = drawPressure([start], [0.5], strokeWidth, strokeColor);
    dot.firstElementChild?.removeAttribute('data-pen-stroke');
    return dot;
  }
  if (
    element.pressures &&
    element.pressures.length === element.points.length &&
    (!fill || fill === 'none' || fill === 'transparent')
  ) {
    return drawPressure(
      points,
      element.pressures,
      strokeWidth,
      strokeColor,
      thinning,tip,live,
    );
  }
  const option: Options = { strokeWidth, stroke: strokeColor, fill, fillStyle: 'solid' };
  const g = PlaitBoard.getRoughSVG(board).curve(points, option);
  setStrokeLinecap(g, 'round');
  return g;
}
