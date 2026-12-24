// Adapted from Excalidraw packages/element/src/shape.ts (9743fa54f920249a594305c9306e8204b6dbeaf7).
// Copyright (c) 2020 Excalidraw. MIT license, see project third-party notices.
import { getStroke } from 'perfect-freehand';
import { tipEnvelope, type Tip } from './tip.ts';
import { LaserPointer } from './laser-pointer/state.ts';

type ExcalidrawFreeDrawElement = {
  points: [number, number][];
  pressures: number[];
  simulatePressure: boolean;
  strokeWidth: number;
  tip?: Tip;
  live?: boolean;
  strokeOptions?: Partial<import('./dynamics').BrushDynamics> & { variability?: 'constant' | 'variable' };
};
const DEFAULT_STROKE_STREAMLINE = 0.5;

export const getFreeDrawSvgPath = (element: ExcalidrawFreeDrawElement) => {
  return getSvgPathFromStroke(element.strokeOptions?.variability === 'constant'
    ? getConstantWidthFreedrawOutline(element) : getVariableWidthFreedrawOutline(element));
};

/**
 * Freedraw stroke geometry tuning constants.
 *
 * These factors are not derived analytically — they were tuned empirically by
 * visually comparing rendered strokes until they matched the desired feel.
 * Treat them as magic numbers backed by visual verification.
 */
const VARIABLE_WIDTH_FREEDRAW = {
  /** Stroke size relative to `strokeWidth` for pressure-sensitive strokes. */
  SIZE_FACTOR: 4.25,
  THINNING: 0.6,
  SMOOTHING: 0.5,
} as const;

const getFreedrawStreamline = (element: ExcalidrawFreeDrawElement) =>
  element.strokeOptions?.streamline ?? DEFAULT_STROKE_STREAMLINE;

// Same laser geometry and pressure mapping as Excalidraw's constant tool.
const getConstantWidthFreedrawOutline = (element: ExcalidrawFreeDrawElement) => {
  const laser = new LaserPointer({
    size: element.strokeWidth * 1.4,
    // LaserPointer interpolates by 1 - streamline. Never freeze at the origin.
    streamline: Math.min(0.95, getFreedrawStreamline(element)),
    simplify: 0,
    sizeMapping: (details) => Math.max(0.1, details.pressure),
  });
  for (const [x,y] of element.points) laser.addPoint([x,y,1]);
  return laser.getStrokeOutline().map(([x,y]) => [x,y]);
};

/**
 * Pressure-sensitive (variable width) freedraw outline, rendered with
 * perfect-freehand. This is the original Excalidraw freedraw look.
 */
const getVariableWidthFreedrawOutline = (element: ExcalidrawFreeDrawElement): [number, number][] => {
  // If input points are empty (should they ever be?) return a dot
  const inputPoints = element.simulatePressure
    ? element.points
    : element.points.length
      ? element.points.map(([x, y], i) => [x, y, element.pressures[i]] as [number, number, number])
      : [[0, 0, 0.5]];

  return getStroke(inputPoints as number[][], {
    simulatePressure: element.simulatePressure,
    size: element.strokeWidth * VARIABLE_WIDTH_FREEDRAW.SIZE_FACTOR,
    thinning: element.strokeOptions?.thinning ?? VARIABLE_WIDTH_FREEDRAW.THINNING,
    smoothing: element.strokeOptions?.smoothing ?? VARIABLE_WIDTH_FREEDRAW.SMOOTHING,
    streamline: getFreedrawStreamline(element),
    easing: (t) => Math.sin((t * Math.PI) / 2), // https://easings.net/#easeOutSine
    last: true,
    ...(element.tip ? tipEnvelope(element.tip,element.points,element.strokeWidth,element.live) : {}),
  }) as [number, number][];
};

const med = (A: number[], B: number[]) => {
  return [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
};

// Trim SVG path data so number are each two decimal points. This
// improves SVG exports, and prevents rendering errors on points
// with long decimals.
const TO_FIXED_PRECISION = /(\s?[A-Z]?,?-?[0-9]*\.[0-9]{0,2})(([0-9]|e|-)*)/g;

export const getSvgPathFromStroke = (points: number[][]): string => {
  if (!points.length) {
    return '';
  }

  const max = points.length - 1;

  return points
    .reduce(
      (acc, point, i, arr) => {
        if (i === max) {
          acc.push(point, med(point, arr[0]), 'L', arr[0], 'Z');
        } else {
          acc.push(point, med(point, arr[i + 1]));
        }
        return acc;
      },
      ['M', points[0], 'Q'],
    )
    .join(' ')
    .replace(TO_FIXED_PRECISION, '$1');
};
