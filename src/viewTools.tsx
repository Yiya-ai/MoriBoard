import { useEffect, useMemo, useState } from 'react'
import {
  BoardTransforms, clearSelectedElement, getRectangleByElements, getSelectedElements,
  PlaitBoard, PlaitPointerType, Transforms, type PlaitElement,
} from '@plait/core'
import { MindElement } from '@plait/mind'
import { Icon } from './icons'
import './viewTools.css'

// Keep the existing board and its undo stack while navigating. Some custom
// tools call transforms directly, so enforce read-only at the operation boundary.
export function installViewTools(board: PlaitBoard, snapEnabled: () => boolean) {
  // Plait uses the same candidate filter for move, equal spacing and resize.
  // Connector binding and the visual dot grid are independent.
  const isAlign = board.isAlign
  board.isAlign = element => snapEnabled() && isAlign(element)
  const apply = board.apply
  board.apply = op => {
    if (!PlaitBoard.isReadonly(board) || op.type === 'set_selection' || op.type === 'set_viewport') apply(op)
  }
}

export function switchView(board: PlaitBoard) {
  const viewing = !PlaitBoard.isReadonly(board)
  board.options.readonly = viewing
  BoardTransforms.updatePointerType(board, viewing ? PlaitPointerType.hand : PlaitPointerType.selection)
  clearSelectedElement(board)
  Transforms.setSelection(board, null)
  return viewing
}

function dimensions(board: PlaitBoard, items: PlaitElement[]) {
  const box = items.length ? getRectangleByElements(board, items, false) : null
  return `${Math.round(box?.width || 0)} × ${Math.round(box?.height || 0)}`
}

export function CanvasStats({ board, close }: { board: PlaitBoard; close: () => void }) {
  const elements = board.children
  const scene = useMemo(() => {
    const visible: PlaitElement[] = []
    function visit(item: PlaitElement) {
      if (item.type === 'group') return
      const mind = MindElement.isMindElement(board, item)
      if (mind && !MindElement.getNode(item)) return
      visible.push(item)
      if (mind && !item.isCollapsed) item.children.forEach(visit)
    }
    elements.forEach(visit)
    return { count: visible.length, size: dimensions(board, visible) }
  }, [board, elements])
  const selected = getSelectedElements(board).filter(item => item.type !== 'group')
  return <aside className="view-stats dock" aria-label="画布统计">
    <header><Icon name="table" size={16} />画布统计
      <button aria-label="关闭画布统计" onClick={close}><Icon name="close" size={15} /></button>
    </header>
    <dl>
      <dt>可见对象</dt><dd>{scene.count}</dd>
      <dt>内容尺寸</dt><dd>{scene.size}</dd>
      <dt>缩放</dt><dd>{Math.round(board.viewport.zoom * 100)}%</dd>
      <dt>已选对象</dt><dd>{selected.length}</dd>
      {selected.length > 0 && <><dt>选区尺寸</dt><dd>{dimensions(board, selected)}</dd></>}
    </dl>
  </aside>
}

const seenKey = 'mori-guide-seen'
export function CanvasGuide({ requested, close }: { requested: boolean; close: () => void }) {
  const [first, setFirst] = useState(() => !localStorage.getItem(seenKey))
  useEffect(() => {
    if (first || requested) localStorage.setItem(seenKey, '1')
  }, [first, requested])
  if (!first && !requested) return null
  const touch = matchMedia('(pointer:coarse)').matches
  return <aside className="view-guide" aria-label="新手引导">
    <svg width="35" height="38" viewBox="0 0 35 38" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <path d="M32 35Q5 31 7 4M2 11L7 3L13 10" />
    </svg>
    <div>
      <strong>{touch ? '轻点顶部工具，再点一次切换选项' : '从顶部选择工具，按 P 自由书写'}</strong>
      <span>{touch ? '单指拖动空白处平移，双指捏合缩放' : '按住空格拖动画布，按 Shift + 1 查看全部'}</span>
      <span>左上角切换画布或导入文件，右上角打开知识库</span>
    </div>
    <button aria-label="关闭新手引导" onClick={() => { setFirst(false); close() }}><Icon name="close" size={16} /></button>
  </aside>
}
