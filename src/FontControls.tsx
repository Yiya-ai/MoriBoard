import { useEffect, useState } from 'react'
import { getTextEditors } from '@plait/common'
import type { PlaitBoard } from '@plait/core'
import { Editor, Range, Text, Transforms } from 'slate'
import { FontPicker } from './FontPicker'
import './fontControls.css'

// Adapted from Excalidraw 9743fa54 FontPicker, actionProperties and icons.tsx.
// The path data is kept at its original viewBox size. See third-party notices.
const families = [
  ['Excalifont', '手绘字体', 'm7.643 15.69 7.774-7.773a2.357 2.357 0 1 0-3.334-3.334L4.31 12.357a3.333 3.333 0 0 0-.977 2.357v1.953h1.953c.884 0 1.732-.352 2.357-.977Z M11.25 5.417l3.333 3.333'],
  ['', '标准字体', 'M5.833 16.667v-10a3.333 3.333 0 0 1 3.334-3.334h1.666a3.333 3.333 0 0 1 3.334 3.334v10M5.833 10.833h8.334'],
  ['Comic Shanns', '代码字体', 'M7 8l-4 4l4 4 M17 8l4 4l-4 4 M14 4l-4 16'],
] as const

const sizes = [
  [16, '小号 16', 'M14.167 6.667a3.333 3.333 0 0 0-3.334-3.334H9.167a3.333 3.333 0 0 0 0 6.667h1.666a3.333 3.333 0 0 1 0 6.667H9.167a3.333 3.333 0 0 1-3.334-3.334'],
  [20, '中号 20', 'M5 16.667V3.333L10 15l5-11.667v13.334'],
  [28, '大号 28', 'M5.833 3.333v13.334h8.334'],
  [36, '特大号 36', 'm1.667 3.333 6.666 13.334M8.333 3.333 1.667 16.667M11.667 3.333v13.334h6.666'],
] as const

const emphasis = [
  ['bold', '粗体', 'M6 10H11a3.3 3.3 0 1 0 0-6.6H6V17H11a3.5 3.5 0 1 0 0-7'],
  ['italic', '斜体', 'M9 4h7M4 16h7M12.5 4l-5 12'],
  ['underlined', '下划线', 'M5.5 3.5v6a4.5 4.5 0 0 0 9 0v-6M4 17h12'],
] as const

type Mark = 'font-family' | 'font-size' | 'bold' | 'italic' | 'underlined'
type Marks = Partial<Record<Mark, string | number | boolean>>

export function FontControls({ board }: { board: PlaitBoard }) {
  // A freshly inserted node can be selected before its Slate root mounts.
  const [, refresh] = useState(0)
  const candidates = getTextEditors(board) ?? []
  const waiting = candidates.some(editor => !editor)
  useEffect(() => {
    if (!waiting) return
    const id = requestAnimationFrame(() => refresh(n => n+1))
    return () => cancelAnimationFrame(id)
  },[board,waiting])
  const editors = candidates.filter(editor => editor?.children?.length)
  if (!editors?.length) return null
  // PlaitMarkEditor removes custom marks such as font-family. Inspect the
  // selected Slate leaves directly, including mixed-format selections.
  const selections = editors.flatMap(editor => {
    if (editor.selection && Range.isCollapsed(editor.selection)) {
      return [(Editor.marks(editor) ?? {}) as Marks]
    }
    const leaves = Editor.nodes(editor, { at: editor.selection ?? [0], match: Text.isText })
    return Array.from(leaves, ([leaf]) => leaf as Marks)
  })
  const apply = (key: Mark, value: string | number | boolean) => {
    for (const editor of editors) {
      // Plait also uses this full-paragraph selection for inactive labels.
      if (!editor.selection) Transforms.select(editor, [0])
      if (value) Editor.addMark(editor, key, value)
      else Editor.removeMark(editor, key)
    }
  }

  function button(title: string, path: string, active: boolean, action: () => void) {
    const code = title === '代码字体'
    return (
      <button type="button" key={title} title={title} aria-label={title} aria-pressed={active}
        onMouseDown={event => event.preventDefault()} onClick={action}>
        <svg aria-hidden="true" viewBox={code ? '0 0 24 24' : '0 0 20 20'} width={20} height={20}
          stroke="currentColor" strokeWidth={title === '粗体' ? 2.2 : code ? 1.5 : 1.25}
          strokeLinejoin="round" strokeLinecap="round" fill="none">
          <path d={path} />
        </svg>
      </button>
    )
  }
  return (
    <div className="mori-font-controls">
      <fieldset>
        <legend>字体</legend>
        <div>
          {families.map(([family, title, d]) => button(title, d,
            selections.every(m => (m['font-family'] || '') === family),
            () => apply('font-family', family)))}
          <FontPicker value={selections.every(m => m['font-family'] === selections[0]?.['font-family'])
            ? String(selections[0]?.['font-family'] || '') : undefined}
            sample={Editor.string(editors[0], [0])} onChange={family => apply('font-family', family)} />
        </div>
      </fieldset>
      <fieldset>
        <legend>字号</legend>
        <div>
          {sizes.map(([size, title, d]) => button(title, d,
            selections.every(m => Number(m['font-size']) === size),
            () => apply('font-size', size)))}
        </div>
      </fieldset>
      <fieldset>
        <legend>文字样式</legend>
        <div>
          {emphasis.map(([key, title, d]) => {
            const active = selections.every(m => !!m[key])
            return button(title, d, active, () => apply(key, !active))
          })}
        </div>
      </fieldset>
    </div>
  )
}
