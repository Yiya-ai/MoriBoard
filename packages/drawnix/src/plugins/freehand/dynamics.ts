import { preferences } from '../../../../../src/profile.ts'
// A stroke stores its own settings so changes to the active brush never
// reinterpret older boards or affect collaborators' renderings.
export type BrushDynamics = {
  streamline: number;
  smoothing: number;
  thinning: number;
};

// Excalidraw 9743fa54 uses a lower streamline for precise input. Persist
// it on new strokes only, so older files keep their original appearance.
export function defaults(classic: boolean, precise = false): BrushDynamics {
  return { streamline: classic ? 0.7 : precise ? 0.2 : 0.5, smoothing: 0.5, thinning: classic ? 0.68 : 0.6 };
}

export function normalizeDynamics(classic: boolean, source?: Partial<BrushDynamics>, precise = false): BrushDynamics {
  const result = defaults(classic, precise);
  for (const key of Object.keys(result) as (keyof BrushDynamics)[]) {
    const value = source?.[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      result[key] = Math.max(0, Math.min(1, value));
    }
  }
  return result;
}

const keyFor = (classic: boolean) => 'mori-dynamics-' + (classic ? 'classic' : 'excalidraw');

export function readDynamics(classic: boolean, precise = false): BrushDynamics {
  try {
    return normalizeDynamics(classic, JSON.parse(preferences.getItem(keyFor(classic)) || '{}'), precise);
  } catch {
    return defaults(classic, precise);
  }
}

export function saveDynamics(classic: boolean, settings: BrushDynamics) {
  preferences.setItem(keyFor(classic), JSON.stringify(normalizeDynamics(classic, settings)));
}
