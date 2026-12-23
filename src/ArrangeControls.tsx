// Adapted from Excalidraw 9743fa54, Actions.tsx and element/src/distribute.ts (MIT).
import {
  getElementsInGroup, getHighestSelectedElements, getRectangleByElements, getSelectedElements,
  PlaitBoard, PlaitGroupElement, PlaitHistoryBoard, Transforms, type PlaitElement, type Point,
} from '@plait/core'
import { MindElement } from '@plait/mind'
import { RadioButton } from '../packages/excalidraw/ui/RadioButton'
import { arrangeIcons } from './arrangeIcons'

const rows = [
  [['左对齐', 'AlignLeft'], ['水平居中', 'CenterHorizontally'], ['右对齐', 'AlignRight'], ['水平分布', 'DistributeHorizontally']],
  [['顶端对齐', 'AlignTop'], ['垂直居中', 'CenterVertically'], ['底端对齐', 'AlignBottom'], ['垂直分布', 'DistributeVertically']],
] as const

function selection(board: PlaitBoard) {
  const selected = getSelectedElements(board)
  if (selected.length < 2 || PlaitBoard.isReadonly(board)) return []
  const groups: PlaitElement[][] = []
  for (const item of getHighestSelectedElements(board)) {
    const members = PlaitGroupElement.isGroup(item) ? getElementsInGroup(board, item, true, false) : [item]
    if (members.some(e => !e.points?.length || e.locked || MindElement.isMindElement(board, e))) return []
    // Bound connectors follow their nodes through Plait. Don't move their endpoints separately.
    const movable = members.filter(e => !e.source?.boundId && !e.target?.boundId)
    if (movable.length) groups.push(movable)
  }
  return groups
}

function arrange(board: PlaitBoard, horizontal: boolean, action: number) {
  const groups = selection(board)
  if (groups.length < (action === 3 ? 3 : 2)) return
  const boxes = groups.map(members => {
    const rect = getRectangleByElements(board, members, false)
    const start = horizontal ? rect.x : rect.y
    const size = horizontal ? rect.width : rect.height
    return { members, start, size, mid: start + size / 2, end: start + size }
  })
  const min = Math.min(...boxes.map(b => b.start))
  const max = Math.max(...boxes.map(b => b.end))
  const gap = (max - min - boxes.reduce((total, b) => total + b.size, 0)) / (boxes.length - 1)
  boxes.sort((a, b) => a.mid - b.mid)
  const first = boxes.find(b => b.start === min)!
  const last = boxes.find(b => b.end === max)!
  let position = min
  let center = first.mid
  PlaitHistoryBoard.withNewBatch(board, () => {
    for (const box of boxes) {
      let delta: number
      if (action === 0) delta = min - box.start
      else if (action === 1) delta = (min + max) / 2 - box.mid
      else if (action === 2) delta = max - box.end
      else if (gap < 0) {
        // On overlap Excalidraw distributes centers between the outermost boxes.
        if (box === first || box === last) continue
        center += (last.mid - first.mid) / (boxes.length - 1)
        delta = center - box.mid
      } else {
        delta = position - box.start
        position += gap + box.size
      }
      if (!Number.isFinite(delta) || Math.abs(delta) < 1e-6) continue
      for (const element of box.members) {
        const points = element.points!.map(([x, y]: Point): Point =>
          horizontal ? [x + delta, y] : [x, y + delta])
        Transforms.setNode(board, { points }, PlaitBoard.findPath(board, element))
      }
    }
  })
}

export function ArrangeControls({ board }: { board: PlaitBoard }) {
  const count = selection(board).length
  if (count < 2) return null
  return <fieldset>
    <legend>对齐</legend>
    <div className="buttonList align-buttons">
      {rows.map((row, index) => <div className="buttonList align-buttons__row" key={index}>
        {row.slice(0, count > 2 ? 4 : 3).map(([title, name], action) =>
          <RadioButton key={name} title={title} onClick={() => arrange(board, index === 0, action)}
            icon={<svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none"
              stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
              <path d={arrangeIcons[name]}/>
            </svg>}/>
        )}
      </div>)}
    </div>
  </fieldset>
}
