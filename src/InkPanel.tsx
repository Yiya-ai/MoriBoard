import { useId, useState, type RefObject } from 'react'
import {
  getSelectedElements,
  PlaitHistoryBoard,
  Transforms,
  type PlaitBoard,
  type PlaitElement,
} from '@plait/core'
import {
  canInk,
  inkOf,
  textureOf,
  cornerOf,
  type Ink,
  type Appearance,
  type Texture,
  type Corner,
} from '../packages/react-board/src/ink'
import type { Paper, Space } from './scene'
import { connectDefaults,applyDrawingStyle,setDrawingStyle } from './drawingDefaults'
import './ink.css'
import { usePanelViewport } from './usePanelViewport'

function preferences(paper: Paper) {
  return {
    moriInk: paper.defaultInk ?? 'clean',
    moriFill: paper.defaultFill ?? 'solid',
    moriCorner: paper.defaultCorner ?? 'native',
  } as const
}

export function useInkDefaults(latest: RefObject<Space>) {
  return (board: PlaitBoard) => {
    connectDefaults(board,()=> {
      const space=latest.current!
      return preferences(space.boards.find(b=>b.id===space.current) ?? space.boards[0])
    })
    const apply = board.apply
    board.apply = (op) => {
      if (
        op.type === 'insert_node' &&
        op.path.length === 1 &&
        PlaitHistoryBoard.isSaving(board) !== false
      ) {
        const node = op.node as PlaitElement
        const space = latest.current
        const paper = space?.boards.find((b) => b.id === space.current)
        if (paper && canInk(node)) {
          // Active handles in Plait use the inserted object as their key.
          applyDrawingStyle(board,node)
          const prefs = preferences(paper)
          if (!node.moriInk && prefs.moriInk !== 'clean') node.moriInk = prefs.moriInk
          if (!node.moriFill && prefs.moriFill !== 'solid') node.moriFill = prefs.moriFill
          if (!node.moriCorner && prefs.moriCorner !== 'native') node.moriCorner = prefs.moriCorner
        }
      }
      apply(op)
    }
  }
}
const styles = [
  ['clean', '标准'],
  ['ink', '手绘'],
  ['sketch', '漫画草稿'],
] as const
const textures = [
  ['solid', '纯色'],
  ['hachure', '斜线'],
  ['cross-hatch', '交叉线'],
] as const
const corners = [
  ['native', '原样'],
  ['square', '直角'],
  ['round', '圆角'],
] as const
// Adapted from Excalidraw packages/excalidraw/components/icons.tsx (MIT,
// 9743fa54). Original Sloppiness* and Fill* paths, with per-instance clips.
const paths = {
  clean:
    'M2.5 12.038c1.655-.885 5.9-3.292 8.568-4.354 2.668-1.063.101 2.821 1.32 3.104 1.218.283 5.112-1.814 5.112-1.814',
  ink: 'M2.5 12.563c1.655-.886 5.9-3.293 8.568-4.355 2.668-1.062.101 2.822 1.32 3.105 1.218.283 5.112-1.814 5.112-1.814m-13.469 2.23c2.963-1.586 6.13-5.62 7.468-4.998 1.338.623-1.153 4.11-.132 5.595 1.02 1.487 6.133-1.43 6.133-1.43',
  sketch:
    'M2.5 11.936c1.737-.879 8.627-5.346 10.42-5.268 1.795.078-.418 5.138.345 5.736.763.598 3.53-1.789 4.235-2.147M2.929 9.788c1.164-.519 5.47-3.28 6.987-3.114 1.519.165 1 3.827 2.121 4.109 1.122.281 3.839-2.016 4.606-2.42',
  solid:
    'M4.91 2.625h10.18a2.284 2.284 0 0 1 2.285 2.284v10.182a2.284 2.284 0 0 1-2.284 2.284H4.909a2.284 2.284 0 0 1-2.284-2.284V4.909a2.284 2.284 0 0 1 2.284-2.284Z',
  tile: 'M5.879 2.625h8.242a3.254 3.254 0 0 1 3.254 3.254v8.242a3.254 3.254 0 0 1-3.254 3.254H5.88a3.254 3.254 0 0 1-3.254-3.254V5.88a3.254 3.254 0 0 1 3.254-3.254Z',
  hachure:
    'M2.258 15.156 15.156 2.258M7.324 20.222 20.222 7.325m-20.444 5.35L12.675-.222m-8.157 18.34L17.416 5.22',
  'cross-hatch':
    'M2.426 15.044 15.044 2.426M7.383 20 20 7.383M0 12.617 12.617 0m-7.98 17.941L17.256 5.324m-2.211 12.25L2.426 4.956M20 12.617 7.383 0m5.234 20L0 7.383m17.941 7.98L5.324 2.745',
} as const
export function StyleIcon({ name }: { name: Ink | Texture | Corner }) {
  const clip = useId()
  const edges = name === 'native' || name === 'square' || name === 'round'
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={edges ? 1.5 : 1.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {name === 'hachure' || name === 'cross-hatch' ? (
        <>
          <defs>
            <clipPath id={clip}>
              <path d={paths.tile} />
            </clipPath>
          </defs>
          <path d={paths.tile} />
          <path d={paths[name]} clipPath={'url(#' + clip + ')'} />
        </>
      ) : name === 'native' ? (
        <path d="M4 7a7 7 0 1 1 0 6M4 2v5h5" />
      ) : name === 'square' || name === 'round' ? (
        <>
          <path d={name === 'square' ? 'M3 11V3H11' : 'M3 11V8a5 5 0 0 1 5-5h3'} />
          <path strokeDasharray=".05 3.45" d="M14 3H17V17H3V14" />
        </>
      ) : (
        <path d={paths[name]} />
      )}
    </svg>
  )
}

// Excalidraw RadioSelection + RadioButton, retaining visible Chinese labels
// and the existing pressed-button semantics for keyboard and touch users.
function StyleRow<T extends Ink | Texture | Corner>({
  label,
  options,
  selected,
  onSelect,
}: {
  label: string
  options: ReadonlyArray<readonly [T, string]>
  selected: (key: T) => boolean
  onSelect: (key: T) => void
}) {
  return (
    <fieldset className="ink-group">
      <legend>{label}</legend>
      <div className="ink-row">
        {options.map(([key, title]) => (
          <button
            key={key}
            type="button"
            title={title}
            aria-pressed={selected(key)}
            onClick={() => onSelect(key)}
          >
            <StyleIcon name={key} />
            {title}
          </button>
        ))}
      </div>
    </fieldset>
  )
}
export function targets(board: PlaitBoard) {
  const selected = new Set(getSelectedElements(board).map((e) => e.id))
  const contains = (e: PlaitElement): boolean => selected.has(e.id) || !!e.children?.some(contains)
  return board.children.flatMap((e, i) =>
    canInk(e) ? [{ element: e, index: i, selected: selected.size > 0 && contains(e) }] : [],
  )
}
export function InkPanel({
  board,
  paper,
  setDefault,
}: {
  board: PlaitBoard
  paper: Paper
  setDefault: (patch: Partial<Paper>) => void
}) {
  usePanelViewport(board)
  const all = targets(board)
  const selection = all.filter((t) => t.selected)
  const [scope, setScope] = useState(selection.length ? 'selected' : all.length ? 'all' : 'new')
  const group = scope === 'all' ? all : scope === 'selected' ? selection : []
  const defaults = preferences(paper)
  const values: Appearance[] = group.length ? group.map((t) => t.element as Appearance) : [defaults]
  const [forNew, setForNew] = useState(!selection.length)
  const active = (key: Ink) => values.every((e) => inkOf(e) === key)
  const texture = (key: Texture) => values.every((e) => textureOf(e) === key)
  const corner = (key: Corner) => values.every((e) => cornerOf(e) === key)
  function choose(patch: Appearance) {
    for (const { element, index } of group) {
      if (Object.entries(patch).some(([k, v]) => element[k] !== v))
        Transforms.setNode(board, patch, [index])
    }
    if (scope === 'new' || forNew) {
      setDrawingStyle(board,patch)
      setDefault({
        ...(patch.moriInk && { defaultInk: patch.moriInk }),
        ...(patch.moriFill && { defaultFill: patch.moriFill }),
        ...(patch.moriCorner && { defaultCorner: patch.moriCorner }),
      })
    }
  }
  return (
    <>
      <div className="segments" aria-label="应用范围">
        {(
          [
            ['selected', '选中图形', selection.length],
            ['all', '整张画布', all.length],
            ['new', '新建图形', 1],
          ] as const
        ).map(([key, title, count]) => (
          <button
            key={key}
            disabled={!count}
            aria-pressed={scope === key}
            onClick={() => {
              setScope(key)
              setForNew(key === 'all')
            }}
          >
            {title}
          </button>
        ))}
      </div>
      <StyleRow
        label="笔触"
        options={styles}
        selected={active}
        onSelect={(moriInk) => choose({ moriInk })}
      />
      <StyleRow
        label="填充纹理"
        options={textures}
        selected={texture}
        onSelect={(moriFill) => choose({ moriFill })}
      />
      <StyleRow
        label="边角"
        options={corners}
        selected={corner}
        onSelect={(moriCorner) => choose({ moriCorner })}
      />
      {scope !== 'new' && (
        <label className="ink-new">
          <input
            type="checkbox"
            checked={forNew}
            onChange={(e) => {
              setForNew(e.target.checked)
              if (e.target.checked)
                setDefault({
                  defaultInk: styles.find(([key]) => active(key))?.[0] ?? defaults.moriInk,
                  defaultFill: textures.find(([key]) => texture(key))?.[0] ?? defaults.moriFill,
                  defaultCorner: corners.find(([key]) => corner(key))?.[0] ?? defaults.moriCorner,
                })
            }}
          />
          同时用于新建图形
        </label>
      )}
      <p>
        {scope === 'new' ? '仅影响之后绘制的图形和导图。' : group.length + ' 个对象，导图按整棵树设置。'}
      </p>
    </>
  )
}
