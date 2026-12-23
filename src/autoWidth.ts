// Excalidraw actionTextAutoResize, adapted to Plait's free text and rotation model.
import { getSelectedElements, PlaitBoard, PlaitHistoryBoard, RectangleClient, Transforms } from '@plait/core'
import { resetPointsAfterResize } from '@plait/common'
import { getTextRectangle, PlaitDrawElement, ShapeDefaultSpace, type PlaitText } from '@plait/draw'
import { isLocked } from './objectLocks'

function freeTexts(board: PlaitBoard) {
  return getSelectedElements(board).filter(PlaitDrawElement.isText)
    .filter(item => item.text && !item.moriFrame && !item.moriEmbed && !isLocked(board,item))
}

export function textWidthMode(board: PlaitBoard) {
  const texts = freeTexts(board)
  return texts.length ? texts.every(item => item.autoSize === true) : undefined
}

function resize(board: PlaitBoard, item: PlaitText, autoSize: boolean) {
  const before = RectangleClient.getRectangleByPoints(item.points)
  const measured = getTextRectangle(board, { ...item, autoSize: true })
  // Keep 1px of editing slack when freezing width, to avoid rounding a
  // fractional last glyph onto an extra line. Pin the aligned top edge.
  const width = autoSize ? measured.width + ShapeDefaultSpace.rectangleAndText * 2 : before.width + 1
  const align = item.text?.align
  const anchor = align === 'center' ? 0.5 : align === 'right' ? 1 : 0
  const after = { ...before, x: before.x + (before.width - width) * anchor, width, height: measured.height }
  const points = item.angle
    ? resetPointsAfterResize(before,after,RectangleClient.getCenterPoint(before),RectangleClient.getCenterPoint(after),item.angle)
    : RectangleClient.getPoints(after)
  Transforms.setNode(board, { points, autoSize, text: { ...item.text } }, PlaitBoard.findPath(board,item))
}

export function toggleTextWidth(board: PlaitBoard) {
  if (PlaitBoard.isReadonly(board) || PlaitBoard.hasBeenTextEditing(board)) return false
  const texts = freeTexts(board)
  if (!texts.length) return false
  const autoSize = texts.some(item => !item.autoSize)
  PlaitHistoryBoard.withNewBatch(board, () => {
    for (const item of texts) {
      if (item.autoSize !== autoSize) resize(board,item,autoSize)
    }
  })
  return true
}
