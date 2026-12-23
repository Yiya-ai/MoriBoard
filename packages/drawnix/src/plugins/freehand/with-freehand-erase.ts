import {
  CoreTransforms,
  PlaitBoard,
  PlaitElement,
  Point,
  isMainPointer,
  toHostPoint,
  toViewBoxPoint,
} from '@plait/core';
import { isDrawingMode } from '@plait/common';
import { Freehand, FreehandShape } from './type';
import { LaserPointer } from '../../utils/laser-pointer';
import { isTwoFingerMode } from '@plait-board/react-board';

export const withFreehandErase = (board: PlaitBoard) => {
  const { pointerDown, pointerMove, pointerUp, pointerCancel, globalPointerUp, touchStart } = board;

  const laserPointer = new LaserPointer();

  let activePointer: number | undefined;
  let frame: number | undefined;
  let pending: Point | undefined;
  const elementsToDelete = new Map<string, string>();

  const checkAndMarkFreehandElementsForDeletion = (point: Point) => {
    const viewBoxPoint = toViewBoxPoint(board, toHostPoint(board, point[0], point[1]));

    const freehandElements = board.children.filter((element) =>
      Freehand.isFreehand(element)
    ) as Freehand[];

    freehandElements.forEach((element) => {
      if (!elementsToDelete.has(element.id) && board.isHit(element, viewBoxPoint)) {
        const group = PlaitElement.getElementG(element);
        elementsToDelete.set(element.id, group.style.opacity);
        group.style.opacity = '0.2';
      }
    });
  };

  const deleteMarkedElements = () => {
    if (elementsToDelete.size > 0) {
      const elementsToRemove = board.children.filter((element) => elementsToDelete.has(element.id));

      if (elementsToRemove.length > 0) {
        CoreTransforms.removeElements(board, elementsToRemove);
      }
    }
  };

  const complete = (commit: boolean) => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    if (commit && pending) checkAndMarkFreehandElementsForDeletion(pending);
    pending = undefined;
    for (const element of board.children) {
      const opacity = elementsToDelete.get(element.id);
      if (opacity !== undefined) PlaitElement.getElementG(element).style.opacity = opacity;
    }
    if (commit && !PlaitBoard.isReadonly(board)) deleteMarkedElements();
    activePointer = undefined;
    elementsToDelete.clear();
    laserPointer.destroy();
  };

  board.touchStart = (event: TouchEvent) => {
    const isEraserPointer = PlaitBoard.isInPointer(board, [FreehandShape.eraser]);
    if (isEraserPointer && isDrawingMode(board)) {
      return event.preventDefault();
    }
    touchStart(event);
  };

  board.pointerDown = (event: PointerEvent) => {
    const isEraserPointer = PlaitBoard.isInPointer(board, [FreehandShape.eraser]);

    if (isEraserPointer && isDrawingMode(board) && isMainPointer(event) && !PlaitBoard.isReadonly(board)) {
      if (activePointer !== undefined) return;
      activePointer = event.pointerId;
      elementsToDelete.clear();
      const currentPoint: Point = [event.x, event.y];
      checkAndMarkFreehandElementsForDeletion(currentPoint);
      laserPointer.init(board);
      return;
    }

    pointerDown(event);
  };

  board.pointerMove = (event: PointerEvent) => {
    if (activePointer !== undefined) {
      if (activePointer !== event.pointerId) return;
      if (isTwoFingerMode(board)) return complete(false);
      pending = [event.x, event.y];
      if (frame === undefined) frame = requestAnimationFrame(() => {
        frame = undefined;
        if (pending) checkAndMarkFreehandElementsForDeletion(pending);
        pending = undefined;
      });
      return;
    }
    pointerMove(event);
  };

  board.pointerCancel = (event: PointerEvent) => {
    if (activePointer !== undefined && activePointer === event.pointerId) complete(false);
    pointerCancel(event);
  };

  board.pointerUp = (event: PointerEvent) => {
    if (activePointer !== undefined && activePointer === event.pointerId) {
      complete(true);
      return;
    }

    pointerUp(event);
  };

  board.globalPointerUp = (event: PointerEvent) => {
    if (activePointer !== undefined && activePointer === event.pointerId) {
      complete(true);
      return;
    }

    globalPointerUp(event);
  };

  return board;
};
