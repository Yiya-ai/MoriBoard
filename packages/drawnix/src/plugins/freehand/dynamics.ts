// A stroke stores its own settings so changes to the active brush never
// reinterpret older boards or affect collaborators' renderings.
export type BrushDynamics = {
  streamline: number;
  smoothing: number;
  thinning: number;
};

export function defaults(classic: boolean): BrushDynamics {
  return { streamline: classic ? 0.7 : 0.5, smoothing: 0.5, thinning: classic ? 0.68 : 0.6 };
}

export function normalizeDynamics(classic: boolean, source?: Partial<BrushDynamics>): BrushDynamics {
  const result = defaults(classic);
  for (const key of Object.keys(result) as (keyof BrushDynamics)[]) {
    const value = source?.[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      result[key] = Math.max(0, Math.min(1, value));
    }
  }
  return result;
}

const keyFor = (classic: boolean) => 'mori-dynamics-' + (classic ? 'classic' : 'excalidraw');

export function readDynamics(classic: boolean): BrushDynamics {
  try {
    return normalizeDynamics(classic, JSON.parse(localStorage.getItem(keyFor(classic)) || '{}'));
  } catch {
    return defaults(classic);
  }
}

export function saveDynamics(classic: boolean, settings: BrushDynamics) {
  localStorage.setItem(keyFor(classic), JSON.stringify(normalizeDynamics(classic, settings)));
}
