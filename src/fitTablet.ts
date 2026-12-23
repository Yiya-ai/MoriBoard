import { BoardTransforms, getRectangleByElements, type PlaitBoard } from '@plait/core'
import { hasTouchInput } from '../packages/react-board/src/touch'
export function fitTablet(board: PlaitBoard) {
  if (!hasTouchInput() || innerWidth < 650 || innerHeight < 520 || !board.children.length)
    return false
  const box = getRectangleByElements(board, board.children, true)
  const top = innerWidth < 700 ? 145 : 94
  const width = innerWidth - 112,
    height = innerHeight - top - 94
  const zoom = Math.min(1.26, width / Math.max(box.width, 1), height / Math.max(box.height, 1))
  BoardTransforms.updateViewport(
    board,
    [box.x + box.width / 2 - (width / 2 + 24) / zoom, box.y + box.height / 2 - (height / 2 + top) / zoom],
    zoom,
  )
  return true
}
