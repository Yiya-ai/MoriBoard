import { useLayoutEffect } from 'react'
import { BoardTransforms, PlaitBoard, getRectangleByElements, getViewportOrigination } from '@plait/core'
export function usePanelViewport(board: PlaitBoard) {
  // Leave the user's viewport alone when the panel already fits. Only undo
  // the temporary framing if they haven't since navigated to another topic.
  useLayoutEffect(() => {
    const panel = document.querySelector('.mori-ui .pane')
    const available = panel?.getBoundingClientRect().left ?? 0
    const start = getViewportOrigination(board)
    if (!start || available < 490 || !board.children.length) return
    const before = board.viewport.zoom
    const bounds = getRectangleByElements(board, board.children, true)
    const right = (bounds.x + bounds.width - start[0]) * before
    if (right < available - 12 || right > innerWidth + 15 || (bounds.x - start[0]) * before < 0) return
    const zoom = Math.min(before, (available - 64) / Math.max(bounds.width, 1))
    const x = bounds.x + bounds.width / 2 - available / (2 * zoom)
    const y = start[1] + (innerHeight / 2) * (1 / before - 1 / zoom)
    BoardTransforms.updateViewport(board, [x, y], zoom)
    return () => {
      const point = getViewportOrigination(board)
      if (
        point &&
        Math.abs(point[0] - x) < 1 &&
        Math.abs(point[1] - y) < 1 &&
        Math.abs(board.viewport.zoom - zoom) < 0.001
      )
        BoardTransforms.updateViewport(board, start, before)
    }
  }, [board])
}
