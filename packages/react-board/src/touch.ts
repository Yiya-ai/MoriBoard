// WebKit may report zero touch points even when touch is the primary input.
export const hasTouchInput = () =>
  navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches;
