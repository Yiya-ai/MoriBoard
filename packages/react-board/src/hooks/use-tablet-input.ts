import { preferences } from '../../../../src/profile.ts'
import { useEffect } from 'react';
import { hitTransformHandle } from '../handles';
import { hasTouchInput } from '../touch';
import { isFilledDrawElement, PlaitDrawElement } from '@plait/draw';
import { insertEditableText } from '../insertEditableText';
import {
  addSelectedElement,
  BoardTransforms,
  clearSelectedElement,
  getSelectedElements,
  getViewportOrigination,
  isHitElement,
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
type ContactPoint = Pick<PointerEvent, 'clientX' | 'clientY'>;
const center = (a: ContactPoint, b: ContactPoint) => ({
  x: (a.clientX + b.clientX) / 2,
  y: (a.clientY + b.clientY) / 2,
  span: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
});

function stop(event: Event) {
  if (event.cancelable) event.preventDefault();
  event.stopPropagation();
}

type TabletLayer = { cancel: () => void; startLasso?: (e: PointerEvent) => void };
const tabletLassos = new WeakMap<PlaitBoard, TabletLayer>();
const touchEvents = ['touchstart','touchmove','touchend','touchcancel'] as const;
const tabletInputs = new WeakMap<PlaitBoard, {
  touchPair: (event: TouchEvent) => void;
  down: (e: PointerEvent, layer: TabletLayer) => void;
  detach: (layer: TabletLayer) => void;
}>();

// Drawing overlays live outside Plait's SVG. Share the same pointer ownership,
// palm rejection, and viewport math while leaving their native drawing handlers intact.
export function attachTabletLayer(board: PlaitBoard, element: Element, cancel: () => void, startLasso?: (e: PointerEvent) => void) {
  const layer = { cancel, startLasso };
  if (startLasso) tabletLassos.set(board, layer);
  const isSurface = (event: Event) => event.target instanceof Element &&
    !event.target.closest('button,input,select,textarea,[contenteditable=true],.ex-properties,.gesture-options');
  const down = (event: Event) => {
    if (event instanceof PointerEvent && isSurface(event)) tabletInputs.get(board)?.down(event, layer);
  };
  // Pointer events own drawing. A native fling can otherwise swallow the next
  // toolbar tap when a drag removes its target (e.g. a completed lasso).
  const touch = (event: Event) => {
    if (!(event instanceof TouchEvent) || !isSurface(event)) return;
    tabletInputs.get(board)?.touchPair(event);
    if (event.cancelable && tabletInputs.has(board)) event.preventDefault();
  };
  element.addEventListener('pointerdown', down, true);
  for (const type of touchEvents) element.addEventListener(type, touch, { capture: true, passive: false });
  return () => {
    element.removeEventListener('pointerdown', down, true);
    for (const type of touchEvents) element.removeEventListener(type, touch, true);
    if (startLasso) tabletLassos.delete(board);
    tabletInputs.get(board)?.detach(layer);
  };
}

// Register after Board has attached its SVG and viewport to Plait.
export function useTabletInput(board: PlaitBoard) {
  useEffect(() => {
    if (!window.PointerEvent) return;
    const viewport = PlaitBoard.getViewportContainer(board);
    const host = PlaitBoard.getHost(board);
    const previousAction = viewport.style.touchAction;
    viewport.style.touchAction = 'none';
    // Imported filled shapes can have no text editor. Plait's strict hit test
    // then fails while looking up the text box and treats the fill as blank.
    // Use the board's shape-aware interior test (including locks and clipping).
    const isHit = board.isHit;
    board.isHit = (element, point, strict) => {
      if (PlaitDrawElement.isGeometry(element) && !('text' in element) &&
          !('texts' in element) && isFilledDrawElement(board, element) &&
          board.isInsidePoint(element, point)) return true;
      return isHit(element, point, strict);
    };
    const fingers = new Map<number, Contact>();
    const palms = new Set<number>();
    let pen: PointerEvent | null = null;
    let penStart = 0;
    let navigating = false;
    let pending: PointerEvent | null = null;
    let drawing: PointerEvent | null = null;
    let surface: TabletLayer | undefined;
    let onlyPen = false;
    let blankSelection = false;
    let tap: PointerEvent | null = null;
    let tapCount = 0;
    let tapStart = 0;
    let tapEligible = false;
    let ignoreDoubleClickUntil = 0;
    let allowSinglePan = false;
    let hoverTimer: number | undefined;
    function clearHoverTimer() {
      window.clearTimeout(hoverTimer);
      hoverTimer = undefined;
    }

    // Excalidraw App.handleCanvasPointerMove (9743fa54, MIT) uses the
    // initial span and scale. Anchor the scene point under the initial
    // midpoint so interleaved finger updates cannot compound rounding.
    type Pair = ReturnType<typeof center>;
    let pinch: { origin: Pair; zoom: number; x: number; y: number; left: number; top: number } | undefined;
    let latest: Pair | undefined;
    let completePairPending = false;
    let pairMoved = false;
    let scaling = false;
    let frame: number | undefined;
    function beginPair(origin: Pair) {
      allowSinglePan = false;
      if (pinch) return;
      pairMoved = scaling = false;
      const {left,top} = PlaitBoard.getBoardContainer(board).getBoundingClientRect();
      const [x,y] = getViewportOrigination(board) ?? [0,0];
      const zoom = board.viewport.zoom;
      pinch = { origin, zoom, left, top, x:x+(origin.x-left)/zoom, y:y+(origin.y-top)/zoom };
    }
    function applyPair() {
      frame = undefined;
      completePairPending = false;
      if (!pinch || !latest) return;
      const {x,y,left,top,origin} = pinch;
      // While translating, a pixel or two of finger jitter shouldn't zoom
      // the entire page. Once a pinch starts, keep its full precision.
      if (Math.abs(latest.span - origin.span) > 2) scaling = true;
      const zoom = scaling
        ? Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, pinch.zoom * latest.span / origin.span))
        : pinch.zoom;
      BoardTransforms.updateViewport(board, [
        x-(latest.x-left)/zoom, y-(latest.y-top)/zoom,
      ], zoom);
      latest = undefined;
    }
    function updatePair(pair: Pair, completePair = false) {
      // Safari may report a complete pair and just one pointer update in
      // the same frame. Prefer the snapshot, then allow pointer-only frames.
      if (!pinch || (completePairPending && !completePair)) return;
      if (tapEligible && Math.abs(pair.span-pinch.origin.span) < TAP_SLOP &&
          Math.hypot(pair.x-pinch.origin.x,pair.y-pinch.origin.y) < TAP_SLOP) return;
      tapEligible = false;
      completePairPending = completePair;
      pairMoved = true;
      latest = pair;
      if (frame === undefined) frame = requestAnimationFrame(applyPair);
    }
    function endPair(commit = true) {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      if (commit) applyPair();
      latest = pinch = undefined;
      completePairPending = pairMoved = scaling = false;
    }

    function cancelTool() {
      pending = null;
      if (surface) {
        surface.cancel();
        return;
      }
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

    function startsBox(e: PointerEvent) {
      if (board.pointer !== PlaitPointerType.selection || e.button !== 0 ||
          PlaitBoard.isReadonly(board) || PlaitBoard.hasBeenTextEditing(board) ||
          hitTransformHandle(board, e)) return false;
      const point = toViewBoxPoint(board, toHostPoint(board, e.clientX, e.clientY));
      // Plait's isHitElement also includes selected bounding boxes.
      return !isHitElement(board, point);
    }

    function startBox(e: PointerEvent) {
      // Plait's mobile path waits 400ms before starting a marquee and cancels
      // it on an early move. Use its immediate desktop path only for this down.
      // The original pointer continues to own all moves, capture and release.
      board.pointerDown(new PointerEvent('pointerdown', {
        clientX: e.clientX, clientY: e.clientY, button: e.button, buttons: e.buttons,
        pointerId: e.pointerId, pointerType: 'mouse', isPrimary: e.isPrimary,
        shiftKey: e.shiftKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey, altKey: e.altKey,
        cancelable: true,
      }));
    }

    function down(e: PointerEvent, layer?: TabletLayer) {
      if (!layer && (!(e.target instanceof Element) || !host.contains(e.target) ||
          e.target.closest('input,textarea,[contenteditable="true"],.plait-board-attached'))) return;
      // Keep Plait's own selection, drag and transform handlers for object hits.
      // Only blank canvas starts a tablet lasso instead of the default marquee.
      const lasso = !layer && tabletLassos.get(board);
      if (lasso && startsBox(e)) layer = lasso;
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return layer?.startLasso?.(e);
      if (e.pointerType === 'pen') {
        clearHoverTimer();
        endPair();
        // Detect the first real canvas contact even when the controls are hidden.
        // A manual choice, including opting into finger drawing, takes precedence.
        if (hasTouchInput() && preferences.getItem('mori-pen-only') === null) {
          preferences.setItem('mori-pen-only', '1');
          window.dispatchEvent(new Event('mori-input-change'));
        }
        tap = null;
        tapEligible = false;
        navigating = false;
        if (fingers.size) {
          cancelTool();
          fingers.forEach((_, id) => palms.add(id));
          fingers.clear();
        }
        if (pen && surface) surface.cancel();
        surface = layer;
        pen = e;
        penStart = e.timeStamp;
        if (layer) return layer.startLasso?.(e);
        drawing = e;
        if (startsBox(e)) {
          e.stopPropagation();
          startBox(e);
        }
        return;
      }
      // Palm contacts remain excluded until lifted, including after a pen up.
      // A large contact patch can be a normal fingertip on an iPad.
      // Reject fingers by overlap with Pencil contact, never by radius alone.
      // A fresh down supersedes an old contact whose up was lost. Keep
      // an established two-finger drag intact if a palm lands beside it.
      palms.delete(e.pointerId);
      if (pen || (pairMoved && fingers.size === 2 && !fingers.has(e.pointerId))) {
        palms.add(e.pointerId);
        stop(e);
        return;
      }
      if (!fingers.size) {
        surface = layer;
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
        const [a,b] = fingers.values();
        if (fingers.size === 2) beginPair(center(a.last,b.last));
        else endPair();
        stop(e);
        return;
      }
      onlyPen = preferences.getItem('mori-pen-only') === '1';
      // As in Excalidraw, pen mode protects drawing tools. Finger selection
      // and text editing remain available without changing the pen preference.
      const selection = !layer && board.pointer === PlaitPointerType.selection;
      const allowFinger = layer ? !!layer.startLasso : selection || board.pointer === 'text' || board.pointer === 'image';
      allowSinglePan = (!layer && board.pointer === PlaitPointerType.hand) || !!PlaitBoard.isReadonly(board);
      navigating = (onlyPen && !allowFinger) || allowSinglePan;
      if (!selection) tap = null;
      if (navigating) return stop(e);
      if (layer) return layer.startLasso?.(e);
      blankSelection = startsBox(e);
      // Wait for a drag or tap before placing a shape. A second finger can
      // then start a pinch without inserting a rectangle or a dot first.
      pending = e;
      e.stopPropagation();
    }

    function move(e: PointerEvent) {
      if (e.pointerType === 'pen' && e.pointerId === pen?.pointerId) {
        if (e.timeStamp < penStart) return stop(e);
        if (surface) return;
        // A single zero-pressure sample is not a lift. Without capture, give
        // the next contact sample a chance to arrive before recovering a lost up.
        if (!e.buttons && !e.pressure && board.pointer === 'feltTipPen') {
          const last = pen;
          if (hoverTimer === undefined && !host.hasPointerCapture(e.pointerId)) {
            hoverTimer = window.setTimeout(() => {
              hoverTimer = undefined;
              if (pen !== last) return;
              pen = drawing = null;
              board.globalPointerUp(last);
            }, 90);
          }
          return;
        }
        clearHoverTimer();
        pen = drawing = e;
        return;
      }
      if (palms.has(e.pointerId)) return stop(e);
      const contact = fingers.get(e.pointerId);
      if (!contact) return;
      const [first, second] = fingers.values();
      if (tapEligible && distance(e,contact.start) < TAP_SLOP) {
        // The other finger may cross the tap threshold first. Pair it with
        // this finger's current coordinates, even before starting a drag.
        if (second) contact.last = e;
        return stop(e);
      }
      tapEligible = false;
      tap = null;
      const before = contact.last;
      contact.last = e;
      if (pending) {
        const origin = pending;
        if (Math.hypot(e.clientX - origin.clientX, e.clientY - origin.clientY) < 4) {
          contact.last = origin;
          return stop(e);
        }
        pending = null;
        if (blankSelection) startBox(origin);
        else board.pointerDown(origin);
      }
      if (!navigating) {
        if (!surface) drawing = e;
        return;
      }
      stop(e);
      if (second) {
        if (fingers.size === 2) updatePair(center(first.last, second.last));
        return;
      }
      if (!allowSinglePan) return;
      const [x,y] = getViewportOrigination(board) ?? [0,0];
      const zoom = board.viewport.zoom;
      BoardTransforms.updateViewport(board, [
        x+(before.clientX-e.clientX)/zoom, y+(before.clientY-e.clientY)/zoom,
      ], zoom);
    }

    function finish(e: PointerEvent) {
      if (palms.delete(e.pointerId)) return stop(e);
      const hadPen = pen?.pointerId === e.pointerId;
      if (hadPen && e.timeStamp < penStart) return stop(e);
      const contact = fingers.get(e.pointerId);
      if (!hadPen && !contact) return;
      // Some browsers coalesce a fast drag's final movement into the release.
      // A single-finger pan must finish at that point before we remove it.
      if (contact && navigating && (allowSinglePan || fingers.size === 2) &&
          e.type === 'pointerup' && distance(e, contact.last) > 0) move(e);
      if (contact && fingers.size === 2) endPair();
      fingers.delete(e.pointerId);
      if (fingers.size === 2) {
        const [a,b] = fingers.values();
        beginPair(center(a.last,b.last));
      }
      if (hadPen) { clearHoverTimer(); pen = null; }
      if (e.type === 'pointercancel') {
        tapEligible = false;
        tap = null;
        cancelTool();
        if (!fingers.size) surface = undefined;
        return stop(e);
      }
      const fromLayer = !!surface;
      if (!fingers.size) surface = undefined;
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
      if (fromLayer) return;
      if (pending && tapEligible && board.pointer === PlaitPointerType.selection) {
        if (tap && e.timeStamp - tap.timeStamp <= TAP_TWICE_TIMEOUT &&
            distance(tap,e) <= DOUBLE_TAP_POSITION_THRESHOLD) {
          tap = pending = null;
          ignoreDoubleClickUntil = performance.now() + TAP_TWICE_TIMEOUT;
          const point = toViewBoxPoint(board, toHostPoint(board, e.clientX, e.clientY));
          if (blankSelection) {
            insertEditableText(board,point);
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
      clearHoverTimer();
      endPair(false);
      cancelTool();
      surface = undefined;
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

    // Safari can deliver the complete pair only in TouchEvents. Both
    // streams feed the same absolute transform, never additive zoom deltas.
    function touchPair(e: TouchEvent) {
      if (pen || palms.size) return;
      if (e.touches.length !== 2 || e.type === 'touchcancel') {
        if (e.type !== 'touchmove') endPair(e.type !== 'touchcancel');
        return;
      }
      const [a,b] = e.touches;
      const surfaceElement = e.currentTarget;
      if (!(surfaceElement instanceof Element) || [a,b].some(t =>
        (t as Touch & {touchType?: string}).touchType === 'stylus' ||
        !(t.target instanceof Node) || !surfaceElement.contains(t.target))) return;
      if (e.cancelable) e.preventDefault();
      const pair = center(a,b);
      if (!pinch) {
        tap = null;
        if (!navigating) cancelTool();
        navigating = true;
        beginPair(pair);
      } else if (e.type === 'touchmove') {
        updatePair(pair, true);
      }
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
        touchPair(e);
        if (
          e.cancelable &&
          (e.type === 'touchmove' || pen || palms.size || (fingers.size && (onlyPen || surface)))
        ) {
          e.preventDefault();
        }
      }
    }

    tabletInputs.set(board, { down, touchPair, detach: layer => {
      if (surface === layer) reset();
    } });
    viewport.addEventListener('pointerdown', down, true);
    viewport.addEventListener('dblclick', suppressSyntheticDoubleClick, true);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', finish, true);
    window.addEventListener('pointercancel', finish, true);
    window.addEventListener('blur', reset);
    for (const name of touchEvents)
      viewport.addEventListener(name, touch, { capture: true, passive: false });
    return () => {
      clearHoverTimer();
      endPair(false);
      tabletInputs.delete(board);
      board.isHit = isHit;
      viewport.style.touchAction = previousAction;
      viewport.removeEventListener('pointerdown', down, true);
      viewport.removeEventListener('dblclick', suppressSyntheticDoubleClick, true);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', finish, true);
      window.removeEventListener('pointercancel', finish, true);
      window.removeEventListener('blur', reset);
      for (const name of touchEvents) viewport.removeEventListener(name, touch, true);
    };
  }, [board]);
}
