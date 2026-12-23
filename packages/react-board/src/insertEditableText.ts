import { getSelectedElements, PlaitBoard, type Point } from '@plait/core';
import { DrawTransforms, editText, PlaitDrawElement } from '@plait/draw';

// Slate mounts in a foreignObject after Plait inserts the text. The same
// focus handoff is needed for a blank-canvas double tap and the text tool.
export function insertEditableText(board: PlaitBoard, point: Point) {
  DrawTransforms.insertText(board, point, '');
  const node = getSelectedElements(board)[0];
  if (!node || !PlaitDrawElement.isText(node)) return;
  requestAnimationFrame(() => {
    if (PlaitBoard.getBoardContainer(board)?.isConnected && getSelectedElements(board)[0] === node &&
        !PlaitBoard.hasBeenTextEditing(board)) editText(board,node);
  });
}
