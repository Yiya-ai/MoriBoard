import { useEffect } from 'react';
import { hitTransformHandle } from '../handles';
import { DrawTransforms, editText, PlaitDrawElement } from '@plait/draw';
import {
  addSelectedElement,
  BoardTransforms,
  clearSelectedElement,
  getSelectedElements,
  getViewportOrigination,
  isHitElement,
  isHitSelectedRectangle,
  MAX_ZOOM,
  MIN_ZOOM,
  PlaitBoard,
  PlaitPointerType,
  toHostPoint,
  toViewBoxPoint,
} from '@plait/core';

// Excalidraw 9743fa54, App.onTouchStart / common constants (MIT).
const TAP_TWICE_TIMEOUT = 300;
const DOUBLE_TAP_POSITION_THRESHOLD = 35;
const TAP_SLOP = 5;
type Contact = { start: PointerEvent; last: PointerEvent };
const distance = (a:PointerEvent, b:PointerEvent) =>
  Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
const center = (a: PointerEvent, b = a) => ({
  x: (a.clientX + b.clientX) / 2,
  y: (a.clientY + b.clientY) / 2,
  span: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
});

function stop(event: Event) {
  if (event.cancelable) event.preventDefault();
  event.stopPropagation();
}

// Register after Board has attached its SVG and viewport to Plait.
export function useTabletInput(board: PlaitBoard) {
  useEffect(() => {
    if (!window.PointerEvent) return;
    const viewport = PlaitBoard.getViewportContainer(board);
    const host = PlaitBoard.getHost(board);
    const previousAction = viewport.style.touchAction;
    viewport.style.touchAction = 'none';
    const fingers = new Map<number, Contact>();
    const palms = new Set<number>();
    let pen: PointerEvent | null = null;
    let navigating = false;
    let pending: PointerEvent | null = null;
    let drawing: PointerEvent | null = null;
    let onlyPen = false;
    let panBlank = false;
    let tap: PointerEvent | null = null;
    let tapCount = 0;
    let tapStart = 0;
    let tapEligible = false;
    let ignoreDoubleClickUntil = 0;

    function cancelTool() {
      pending = null;
      if (!drawing) return;
      const event = drawing;
      drawing = null;
      board.pointerCancel(event);
      // Plait clears geometry / arrow previews on different release handlers.
      // Those same handlers would insert the abandoned preview into history.
      const pointer = board.pointer;
      const selection = [...getSelectedElements(board)];
      const apply = board.apply;
      let discarded = false;
      board.apply = op => {
        if (op.type === 'insert_node') { discarded = true; return; }
        apply(op);
      };
      try {
        board.globalPointerUp(event);
        if (pointer !== PlaitPointerType.selection && pointer !== PlaitPointerType.hand) {
          board.pointerUp(event);
        }
      } finally {
        board.apply = apply;
        if (discarded) {
          clearSelectedElement(board);
          addSelectedElement(board, selection);
          BoardTransforms.updatePointerType(board, pointer);
        }
      }
    }

    function down(e: PointerEvent) {
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      if (!(e.target instanceof Element) || !host.contains(e.target)) return;
      if (e.target.closest('input,textarea,[contenteditable="true"],.plait-board-attached')) return;
      if (e.pointerType === 'pen') {
        tap = null;
        tapEligible = false;
        navigating = false;
        if (fingers.size) {
          cancelTool();
          fingers.forEach((_, id) => palms.add(id));
          fingers.clear();
        }
        pen = drawing = e;
        return;
      }
      // Palm contacts remain excluded until lifted, including after a pen up.
      if (pen || (Math.min(e.width, e.height) >= 48 && localStorage.getItem('mori-pen-only') === '1')) {
        palms.add(e.pointerId);
        stop(e);
        return;
      }
      if (!fingers.size) {
        tapStart = e.timeStamp;
        tapCount = 0;
        tapEligible = !PlaitBoard.isReadonly(board) && !PlaitBoard.hasBeenTextEditing(board);
      }
      fingers.set(e.pointerId, { start: e, last: e });
      tapCount++;
      if (tapCount !== fingers.size || tapCount > 3 || e.timeStamp - tapStart > 165) tapEligible = false;
      if (fingers.size > 1) {
        tap = null;
        cancelTool();
        navigating = true;
        stop(e);
        return;
      }
      onlyPen = localStorage.getItem('mori-pen-only') === '1';
      // As in Excalidraw, pen mode protects drawing tools. Finger selection
      // and text editing remain available without changing the pen preference.
      const selection = board.pointer === PlaitPointerType.selection;
      navigating = (onlyPen && !selection && board.pointer !== 'text' && board.pointer !== 'image') ||
        board.pointer === PlaitPointerType.hand || !!PlaitBoard.isReadonly(board);
      if (!selection) tap = null;
      if (navigating) return stop(e);
      panBlank = false;
      if (board.pointer === PlaitPointerType.selection) {
        const point = toViewBoxPoint(board, toHostPoint(board, e.clientX, e.clientY));
        panBlank = !hitTransformHandle(board, e) && !isHitElement(board, point) && !isHitSelectedRectangle(board, point);
      }
      // Wait for a drag or tap before placing a shape. A second finger can
      // then start a pinch without inserting a rectangle or a dot first.
      pending = e;
      e.stopPropagation();
    }

    function move(e: PointerEvent) {
      if (e.pointerType === 'pen' && e.pointerId === pen?.pointerId) {
        pen = drawing = e;
        return;
      }
      if (palms.has(e.pointerId)) return stop(e);
      const contact = fingers.get(e.pointerId);
      if (!contact) return;
      const [first, second] = fingers.values();
      if (tapEligible && distance(e,contact.start) < TAP_SLOP) return stop(e);
      tapEligible = false;
      tap = null;
      const before = center(first.last, second?.last);
      contact.last = e;
      if (pending) {
        const origin = pending;
        if (Math.hypot(e.clientX - origin.clientX, e.clientY - origin.clientY) < 4) {
          contact.last = origin;
          return stop(e);
        }
        pending = null;
        navigating = panBlank;
        if (!navigating) board.pointerDown(origin);
      }
      if (!navigating) {
        drawing = e;
        return;
      }
      stop(e);
      if (contact !== first && contact !== second) return;
      const after = center(first.last, second?.last);
      const rect = PlaitBoard.getBoardContainer(board).getBoundingClientRect();
      const [x, y] = getViewportOrigination(board) ?? [0, 0];
      const oldZoom = board.viewport.zoom;
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (oldZoom * after.span) / before.span));
      BoardTransforms.updateViewport(
        board,
        [
          x + (before.x - rect.left) / oldZoom - (after.x - rect.left) / zoom,
          y + (before.y - rect.top) / oldZoom - (after.y - rect.top) / zoom,
        ],
        zoom,
      );
    }

    function finish(e: PointerEvent) {
      if (palms.delete(e.pointerId)) return stop(e);
      const hadPen = pen?.pointerId === e.pointerId;
      const contact = fingers.get(e.pointerId);
      if (!hadPen && !fingers.delete(e.pointerId)) return;
      if (hadPen) pen = null;
      if (e.type === 'pointercancel') {
        tapEligible = false;
        tap = null;
        cancelTool();
        return stop(e);
      }
      if (contact && (distance(contact.start,e) >= TAP_SLOP || e.timeStamp - tapStart > TAP_TWICE_TIMEOUT)) {
        tapEligible = false;
        tap = null;
      }
      if (!hadPen && navigating) {
        if (!fingers.size && tapEligible && !PlaitBoard.isReadonly(board) && !PlaitBoard.hasBeenTextEditing(board)) {
          if (tapCount === 2) board.undo();
          if (tapCount === 3) board.redo();
        }
        return stop(e);
      }
      if (pending && tapEligible && board.pointer === PlaitPointerType.selection) {
        if (tap && e.timeStamp - tap.timeStamp <= TAP_TWICE_TIMEOUT &&
            distance(tap,e) <= DOUBLE_TAP_POSITION_THRESHOLD) {
          tap = pending = null;
          ignoreDoubleClickUntil = performance.now() + TAP_TWICE_TIMEOUT;
          const point = toViewBoxPoint(board, toHostPoint(board, e.clientX, e.clientY));
          if (panBlank) {
            DrawTransforms.insertText(board,point,'');
            const node = getSelectedElements(board)[0];
            if (node && PlaitDrawElement.isText(node)) requestAnimationFrame(() => {
              if (host.isConnected && getSelectedElements(board)[0] === node && !PlaitBoard.hasBeenTextEditing(board)) editText(board,node);
            });
          } else {
            board.dblClick(e);
          }
          return stop(e);
        }
        tap = e;
      }
      if (pending) board.pointerDown(pending);
      pending = drawing = null;
    }

    function reset() {
      cancelTool();
      fingers.clear();
      palms.clear();
      pen = null;
      tap = null;
      navigating = tapEligible = false;
    }

    function suppressSyntheticDoubleClick(e: MouseEvent) {
      if (performance.now() < ignoreDoubleClickUntil) stop(e);
    }
    function visibility() {
      if (document.hidden) reset();
    }

    function touch(e: TouchEvent) {
      // Safari also emits TouchEvents for Pencil and touch. Keep its legacy
      // pinch plugin out of the same gesture without suppressing text taps.
      if (
        e.target instanceof Element &&
        host.contains(e.target) &&
        !e.target.closest('[contenteditable="true"],input,textarea')
      ) {
        e.stopPropagation();
        if (
          e.cancelable &&
          (e.type === 'touchmove' || pen || palms.size || (fingers.size && onlyPen))
        ) {
          e.preventDefault();
        }
      }
    }

    viewport.addEventListener('pointerdown', down, true);
    viewport.addEventListener('dblclick', suppressSyntheticDoubleClick, true);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', finish, true);
    window.addEventListener('pointercancel', finish, true);
    window.addEventListener('blur', reset);
    const events = ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const;
    for (const name of events)
      viewport.addEventListener(name, touch, { capture: true, passive: false });
    return () => {
      viewport.style.touchAction = previousAction;
      viewport.removeEventListener('pointerdown', down, true);
      viewport.removeEventListener('dblclick', suppressSyntheticDoubleClick, true);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', finish, true);
      window.removeEventListener('pointercancel', finish, true);
      window.removeEventListener('blur', reset);
      for (const name of events) viewport.removeEventListener(name, touch, true);
    };
  }, [board]);
}
