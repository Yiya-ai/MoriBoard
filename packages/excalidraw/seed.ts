/** Stable across SVG redraws, board reloads and Excalidraw exports. */
export function seedOf(id: string) {
  let value = 5381
  for (const c of id) value = Math.imul(value, 33) ^ c.charCodeAt(0)
  return (value & 0x7fffffff) || 1
}
