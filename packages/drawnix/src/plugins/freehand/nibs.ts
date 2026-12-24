import { preferences } from '../../../../../src/profile.ts'
import { normalizeDynamics, type BrushDynamics } from './dynamics.ts';
import type { FreehandDrawOptions } from './presets';

const designs = {
  ballpoint:   { label:'圆珠笔', widths:[1.5, 2.5, 4], dynamics:[0.24, 0.42, 0.18] },
  fountain:    { label:'钢笔', widths:[2, 3, 5], dynamics:[0.22, 0.44, 0.72] },
  brush:       { label:'毛笔', widths:[4, 7, 12], dynamics:[0.32, 0.48, 0.88] },
  pencil:      { label:'铅笔', widths:[2, 3, 5], dynamics:[0.18, 0.28, 0.48] },
  marker:      { label:'马克笔', widths:[5, 9, 14], dynamics:[0.30, 0.4, 0.36] },
  highlighter: { label:'荧光笔', widths:[12, 16, 20], dynamics:[0.28, 0.45, 0.25] },
};

export type Nib = keyof typeof designs;
export type InkPattern = 'solid' | 'dashed' | 'dotted';
export type NibSettings = {
  nib: Nib;
  dynamics: BrushDynamics;
  presets: FreehandDrawOptions[];
  opacity: number;
  variable: boolean;
  pattern: InkPattern;
  straight: boolean;
  fill: string;
};

export const nibs = Object.keys(designs) as Nib[];
export const nibLabel = (nib: Nib) => designs[nib].label;
export const isNib = (value: unknown): value is Nib =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(designs, value);

export function nibDefaults(nib: Nib): NibSettings {
  const { widths, dynamics:[streamline, smoothing, thinning] } = designs[nib];
  const colors = nib === 'highlighter' ? ['#ffdb15','#ff85b3','#30e4b4']
    : nib === 'pencil' ? ['#303442','#c92a2a','#1864ab'] : ['#1e1e1e','#e03131','#1971c2'];
  return {
    nib, presets: widths.map((strokeWidth, i) => ({ strokeWidth, strokeColor: colors[i] })),
    dynamics: { streamline, smoothing, thinning },
    variable: nib !== 'highlighter' && nib !== 'marker',
    opacity: nib === 'highlighter' ? 42 : nib === 'marker' ? 88 : 100,
    pattern:'solid', straight:false, fill:'transparent',
  };
}

const hex = (val: unknown): val is string => typeof val === 'string' && /^#[\da-f]{6}$/i.test(val);
export function readNib(nib: Nib): NibSettings {
  const result = nibDefaults(nib);
  try {
    const stored = JSON.parse(preferences.getItem('mori-nib-' + nib) || 'null');
    if (stored?.nib !== nib) return result;
    result.dynamics = normalizeDynamics(false, { ...result.dynamics, ...stored.dynamics });
    if (typeof stored.variable === 'boolean') result.variable = stored.variable;
    if (Number.isFinite(stored.opacity)) result.opacity = Math.max(0, Math.min(100, stored.opacity));
    if (hex(stored.fill)) result.fill = stored.fill;
    if (nib === 'highlighter') result.straight = stored.straight === true;
    if (nib === 'ballpoint' && (stored.pattern === 'dashed' || stored.pattern === 'dotted')) result.pattern = stored.pattern;
    result.presets.forEach((preset, i) => {
      const custom = stored.presets?.[i];
      if (hex(custom?.strokeColor)) preset.strokeColor = custom.strokeColor;
      if (Number.isFinite(custom?.strokeWidth)) preset.strokeWidth = Math.max(1, Math.min(24, custom.strokeWidth));
    });
  } catch { /* Unavailable or malformed preferences only affect this nib. */ }
  return result;
}

// Suppress isolated pressure dropouts. Keep raw samples intact for exchange,
// and never average the zero-pressure lift into the middle of a stroke.
export function smoothPressure(samples: number[], amount: number) {
  if (samples.length < 5 || amount <= 0) return samples;
  return samples.map((p, i) => {
    if (!i || i === samples.length - 1 || (i === samples.length - 2 && !samples[i + 1])) return p;
    const a = samples[i - 1], b = samples[i + 1];
    const median = Math.max(Math.min(a,b), Math.min(Math.max(a,b),p));
    return p + (median - p) * Math.min(1, amount * 1.45);
  });
}
