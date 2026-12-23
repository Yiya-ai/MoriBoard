// Excalidraw's TOOLS bindings (Tools.tsx, 9743fa54, MIT) mapped onto
// Drawnix pointers. Existing letter bindings stay in with-hotkey.ts.
import { useEffect, useState } from 'react';
import { BoardTransforms, PlaitBoard, PlaitPointerType, clearSelectedElement } from '@plait/core';
import { BoardCreationMode, setCreationMode } from '@plait/common';
import { ArrowLineShape, BasicShapes, FlowchartSymbols, VectorLinePointerType } from '@plait/draw';
import { FreehandShape } from '../../../plugins/freehand/type';
import { useDrawnix, type DrawnixPointerType, type DrawnixToolState } from '../../../hooks/use-drawnix';
import { addImage } from '../../../utils/image';

const keys: Record<string, DrawnixPointerType> = {
  // Plait's letter bindings require board focus. After tapping a tablet
  // flyout, focus may still be on a button. Respect already-handled events.
  v: PlaitPointerType.selection,
  h: PlaitPointerType.hand,
  r: BasicShapes.rectangle,
  o: BasicShapes.ellipse,
  e: FreehandShape.eraser,
  t: BasicShapes.text,
  p: FreehandShape.feltTipPen,
  '1': PlaitPointerType.selection,
  '2': BasicShapes.rectangle,
  '3': BasicShapes.diamond,
  d: BasicShapes.diamond,
  '4': BasicShapes.ellipse,
  '5': ArrowLineShape.straight,
  '6': VectorLinePointerType.vectorLine,
  l: VectorLinePointerType.vectorLine,
  '7': FreehandShape.feltTipPen,
  '8': BasicShapes.text,
  '0': FreehandShape.eraser,
};

export const folded = '(pointer: fine) and (min-width: 961px) and (max-width: 1279px), (pointer: fine) and (max-width: 739px), (pointer: coarse) and (max-width: 699px), (pointer: coarse) and (max-height: 519px)';

export function useToolbar(board: PlaitBoard, insertNote?: () => void) {
  const [locked, setLocked] = useState(false);
  const [compact, setCompact] = useState(() => matchMedia(folded).matches);
  const { setAppState } = useDrawnix();

  useEffect(() => {
    const media = matchMedia(folded);
    const resize = () => setCompact(media.matches);
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);

  useEffect(() => {
    const activate = (pointer: DrawnixPointerType) => {
      const patch: Partial<DrawnixToolState> = { pointer };
      if (Object.values(BasicShapes).includes(pointer as BasicShapes) && pointer !== BasicShapes.text)
        patch.lastShapePointer = pointer as BasicShapes;
      if (pointer === ArrowLineShape.straight) patch.lastArrowPointer = pointer;
      if (pointer === FreehandShape.eraser || pointer === FreehandShape.feltTipPen)
        patch.lastFreehandPointer = pointer;
      setCreationMode(board, pointer === BasicShapes.text ? BoardCreationMode.dnd : BoardCreationMode.drawing);
      BoardTransforms.updatePointerType(board, pointer);
      setAppState(state => ({ ...state, toolState: { ...state.toolState, ...patch } }));
    };
    function keyDown(event: KeyboardEvent) {
      const target = event.target instanceof Element ? event.target : null;
      if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.isComposing ||
          event.repeat || event.defaultPrevented || PlaitBoard.isReadonly(board) ||
          PlaitBoard.hasBeenTextEditing(board) || document.querySelector('[role=dialog][aria-modal=true]') ||
          target?.closest('input, textarea, select, [contenteditable=true], .mori-ui, .ex-color-popup') ||
          (target?.closest('.ex-properties') && !target.closest('.quick-ink-strip'))) return;
      const key = event.key.toLowerCase();
      if (key === 'q') setLocked(value => !value);
      else if (key === 'n' && insertNote) insertNote();
      else if (key === '9') addImage(board);
      else if (keys[key]) activate(keys[key]);
      else return;
      event.preventDefault();
    }
    window.addEventListener('keydown', keyDown);
    return () => window.removeEventListener('keydown', keyDown);
  }, [board, insertNote, setAppState]);

  // Plait finishes polylines on double-click. A drag also commits a
  // single segment, including when an SVG label retained keyboard focus.
  useEffect(() => {
    const host = PlaitBoard.getElementHost(board)?.ownerSVGElement;
    if (!host) return;
    let start: PointerEvent | undefined;
    const down = (e: PointerEvent) => {
      start = e.isPrimary && e.button === 0 && board.pointer === VectorLinePointerType.vectorLine
        ? e : undefined;
    };
    const finish = (e: MouseEvent) => {
      if (board.pointer !== VectorLinePointerType.vectorLine || PlaitBoard.isReadonly(board)) return;
      board.dblClick(e);
      if (board.pointer !== VectorLinePointerType.vectorLine) {
        setAppState(state => ({ ...state, toolState: { ...state.toolState, pointer: board.pointer as DrawnixPointerType } }));
      }
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId === start?.pointerId && Math.hypot(e.x - start.x, e.y - start.y) > 5) finish(e);
      start = undefined;
    };
    const doubleClick = (e: MouseEvent) => {
      if (!PlaitBoard.isFocus(board)) finish(e);
    };
    host.addEventListener('pointerdown', down, true);
    host.addEventListener('dblclick', doubleClick);
    window.addEventListener('pointerup', up);
    return () => {
      host.removeEventListener('pointerdown', down, true);
      host.removeEventListener('dblclick', doubleClick);
      window.removeEventListener('pointerup', up);
    };
  }, [board, setAppState]);

  useEffect(() => {
    if (!locked) return;
    // Plait returns to selection after inserting a shape. Restore the tool
    // only after an actual drawing gesture, never a cancelled press or pan.
    const host = PlaitBoard.getElementHost(board).ownerSVGElement!;
    let start: { pointer: DrawnixPointerType; count: number; id: number } | undefined;
    const down = (e: PointerEvent) => {
      const pointer = board.pointer as DrawnixPointerType;
      if (e.isPrimary && e.button === 0 && pointer !== BasicShapes.text &&
          (Object.values(ArrowLineShape).includes(pointer as ArrowLineShape) ||
            Object.values(BasicShapes).includes(pointer as BasicShapes) ||
            Object.values(FlowchartSymbols).includes(pointer as FlowchartSymbols))) {
        start = { pointer, count: board.children.length, id: e.pointerId };
      }
    };
    const up = (e: PointerEvent) => {
      if (start?.id !== e.pointerId) return;
      const { pointer, count } = start;
      start = undefined;
      queueMicrotask(() => {
        if (board.children.length <= count || board.pointer !== PlaitPointerType.selection ||
            PlaitBoard.hasBeenTextEditing(board) || !host.isConnected) return;
        clearSelectedElement(board);
        setCreationMode(board, BoardCreationMode.drawing);
        BoardTransforms.updatePointerType(board, pointer);
        setAppState(state => ({ ...state, toolState: { ...state.toolState, pointer } }));
      });
    };
    host.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up);
    return () => {
      host.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up);
    };
  }, [locked, board, setAppState]);
  return { locked, setLocked, compact };
}
