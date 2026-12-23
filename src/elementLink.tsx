import { createContext, useContext } from 'react'
import {
  BoardTransforms, clearSelectedElement, getElementById, getRectangleByElements,
  PlaitBoard, PlaitPointerType, Transforms, type PlaitElement,
} from '@plait/core'
import { MindElement } from '@plait/mind'
import { Icon } from './icons'

// Only the local workspace provides this context. Room links and any URL
// parameters are deliberately excluded from the generated address.
export const ElementLinks = createContext<{ paper: string; toast: (message: string) => void } | null>(null)

export function ElementLinkButton({ element }: { element: PlaitElement }) {
  const local = useContext(ElementLinks)
  if (!local || !element.id || element.type === 'group') return null
  const copy = async () => {
    const fragment = new URLSearchParams({ 'local-board': local.paper, element: element.id })
    const link = location.origin + location.pathname + '#' + fragment
    try {
      await navigator.clipboard.writeText(link)
      local.toast('已复制对象链接，仅本机同一浏览器可用')
    } catch {
      window.prompt('复制对象链接，仅本机同一浏览器可用', link)
    }
  }
  return <button className="ex-option" type="button" aria-label="复制本机对象链接"
    title="复制本机对象链接" onClick={copy}><Icon name="link" size={17}/></button>
}

export function locateElement(board: PlaitBoard, id: string) {
  const item = getElementById(board, id)
  if (!item || item.type === 'group') return false
  // A collapsed branch has no layout. Navigation must not change the tree.
  if (MindElement.isMindElement(board, item) && !MindElement.getNode(item)) return false
  const box = getRectangleByElements(board, [item], false)
  const host = PlaitBoard.getBoardContainer(board).getBoundingClientRect()
  const zoom = Math.max(.1, Math.min(Math.max(board.viewport.zoom, 1),
    (host.width - 100) / Math.max(1, box.width), (host.height - 160) / Math.max(1, box.height)))
  if (!PlaitBoard.isReadonly(board)) {
    BoardTransforms.updatePointerType(board, PlaitPointerType.selection)
    clearSelectedElement(board)
    Transforms.addSelectionWithTemporaryElements(board, [item])
  }
  BoardTransforms.updateViewport(board, [
    box.x + box.width / 2 - host.width / 2 / zoom,
    box.y + box.height / 2 - host.height / 2 / zoom,
  ], zoom)
  return true
}
