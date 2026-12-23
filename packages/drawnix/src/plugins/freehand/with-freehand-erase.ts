import {
  CoreTransforms, getElementsInGroup, getHighestGroup, HIT_DISTANCE_BUFFER, PlaitBoard, PlaitElement,
  PlaitHistoryBoard, Point, Transforms, distanceBetweenPointAndSegment, isMainPointer, toHostPoint,
  toViewBoxPoint, rotateAntiPointsByElement,
} from '@plait/core';
import { isDrawingMode } from '@plait/common';
import { Freehand, FreehandShape } from './type';
import { LaserPointer } from '../../utils/laser-pointer';
import { isTwoFingerMode } from '@plait-board/react-board';
import { eraseMode } from './erase-mode';
import { isLocked } from '../../../../../src/objectLocks';

// Adapted from Excalidraw 9743fa54 eraser/index.ts and math/src/segment.ts
// (MIT). A fast diagonal may cross a stroke without hitting either endpoint.
function crosses(a: Point, b: Point, c: Point, d: Point, tolerance: number) {
  const dx = b[0] - a[0], dy = b[1] - a[1], u = d[0] - c[0], v = d[1] - c[1];
  const det = dx * v - dy * u;
  if (det) {
    const x = c[0] - a[0], y = c[1] - a[1];
    const t = (x * v - y * u) / det, s = (x * dy - y * dx) / det;
    if (t >= 0 && t <= 1 && s >= 0 && s <= 1) return true;
  }
  return distanceBetweenPointAndSegment(...a,...c,...d) <= tolerance ||
    distanceBetweenPointAndSegment(...b,...c,...d) <= tolerance ||
    distanceBetweenPointAndSegment(...c,...a,...b) <= tolerance ||
    distanceBetweenPointAndSegment(...d,...a,...b) <= tolerance;
}

type Bounds = Map<PlaitElement, ReturnType<PlaitBoard['getRectangle']>>;
function hit(board: PlaitBoard, el: PlaitElement, a: Point, b: Point, bounds: Bounds) {
  const radius = Math.max(2.25, 5 / board.viewport.zoom) + (el.strokeWidth || 1) / 2;
  if (!el.angle) {
    // Measuring a long stroke visits every sample. Reuse the extent for
    // the rest of this gesture. Plait replaces elements on edits.
    const box = bounds.get(el) ?? board.getRectangle(el);
    if (box) bounds.set(el,box);
    if (!box || Math.max(a[0],b[0]) < box.x-radius || Math.min(a[0],b[0]) > box.x+box.width+radius ||
        Math.max(a[1],b[1]) < box.y-radius || Math.min(a[1],b[1]) > box.y+box.height+radius) return false;
  }
  if (Freehand.isFreehand(el) && !el.moriRegion && !el.moriFrameId) {
    const from = rotateAntiPointsByElement(board,a,el) || a;
    const to = rotateAntiPointsByElement(board,b,el) || b;
    const points = el.points;
    for (let i=0; i<points.length; i++) {
      if (crosses(from,to,points[Math.max(i-1,0)],points[i],radius)) return true;
    }
    return !!el.fill && el.fill !== 'none' && board.isHit(el,b);
  }
  // Keep native hit testing for clipped ink, even-odd fills, text, curves
  // and shape edges. Interpolate in board coordinates, including the lift.
  const dx = b[0]-a[0], dy = b[1]-a[1];
  const steps = Math.max(1, Math.ceil(Math.hypot(dx,dy)/HIT_DISTANCE_BUFFER));
  for (let i=1; i<=steps; i++) {
    if (board.isHit(el,[a[0]+dx*i/steps,a[1]+dy*i/steps])) return true;
  }
  return false;
}

const supported = (el: PlaitElement) => !el.moriFrame && !el.moriEmbed &&
  ['freehand','geometry','image','vector-line','arrow-line'].includes(el.type ?? '');

export const withFreehandErase = (board: PlaitBoard) => {
  const { pointerDown, pointerMove, pointerUp, pointerCancel, globalPointerUp, touchStart } = board;
  const laserPointer = new LaserPointer();
  const marked = new Map<string, string>();
  const bounds: Bounds = new Map();
  let owner: PointerEvent | undefined;
  let previous: Point | undefined;
  let objects = false;

  function mark(element: PlaitElement, restore: boolean) {
    const group = objects && element.groupId && getHighestGroup(board,element);
    const items = group ? [group,...getElementsInGroup(board,group,true,true)] : [element];
    if (items.some(el=>isLocked(board,el) || (el.type !== 'group' && !supported(el)))) return;
    for (const item of items) {
      const node = item.type === 'group' ? undefined : PlaitElement.getElementG(item);
      if (restore) {
        const opacity = marked.get(item.id);
        if (node && opacity !== undefined) node.style.opacity = opacity;
        marked.delete(item.id);
      } else if (!marked.has(item.id)) {
        marked.set(item.id,node?.style.opacity ?? '');
        if (node) node.style.opacity = '0.2';
      }
    }
  }

  function sample(e: PointerEvent) {
    const point = toViewBoxPoint(board,toHostPoint(board,e.clientX,e.clientY));
    const from = previous ?? point;
    previous = point;
    for (const el of board.children) {
      if (marked.has(el.id) !== e.altKey || !(objects ? supported(el) : Freehand.isFreehand(el)) ||
          isLocked(board,el)) continue;
      if (hit(board,el,from,point,bounds)) mark(el,e.altKey);
    }
  }

  function commit() {
    if (!marked.size || PlaitBoard.isReadonly(board)) return;
    const removing = board.children.filter(e=>marked.has(e.id) && !isLocked(board,e));
    const ids = new Set(removing.map(e=>e.id));
    PlaitHistoryBoard.withNewBatch(board,()=>{
      // Keep connectors that weren't touched. A detached end retains its
      // coordinates and arrowhead, just like Excalidraw eraseElements().
      if (objects) board.children.forEach((el,index)=>{
        if (el.type !== 'arrow-line' || ids.has(el.id) || isLocked(board,el)) return;
        const change: Partial<PlaitElement> = {};
        for (const side of ['source','target'] as const) {
          if (ids.has(el[side]?.boundId)) change[side] = {marker:el[side].marker};
        }
        if (change.source || change.target) Transforms.setNode(board,change,[index]);
      });
      CoreTransforms.removeElements(board,removing);
    });
  }

  function complete(apply: boolean) {
    if (!owner) return;
    owner = undefined;
    window.removeEventListener('keydown',escape,true);
    window.removeEventListener('blur',cancel);
    for (const element of board.children) {
      const opacity = marked.get(element.id);
      if (opacity !== undefined && element.type !== 'group') PlaitElement.getElementG(element).style.opacity = opacity;
    }
    laserPointer.destroy();
    if (apply && board.pointer === FreehandShape.eraser) {
      // The eraser consumes pointerDown, so Plait never focuses the board
      // itself. Keep keyboard undo available after a tool or overlay click.
      if (previous && !PlaitBoard.isFocus(board)) {
        Transforms.setSelection(board,{anchor:previous,focus:previous});
      }
      commit();
    }
    previous = undefined;
    marked.clear();
    bounds.clear();
  }
  function cancel() { complete(false); }
  function escape(event: KeyboardEvent) {
    if (event.key === 'Escape') cancel();
  }

  board.touchStart = event => {
    if (board.pointer === FreehandShape.eraser && isDrawingMode(board)) return event.preventDefault();
    touchStart(event);
  };

  board.pointerDown = event => {
    if (owner && event.pointerType === 'pen' && isMainPointer(event)) cancel();
    if (board.pointer === FreehandShape.eraser && isDrawingMode(board) && isMainPointer(event) && !PlaitBoard.isReadonly(board)) {
      if (owner) return;
      owner = event;
      objects = eraseMode();
      window.addEventListener('keydown',escape,true);
      window.addEventListener('blur',cancel);
      sample(event);
      laserPointer.init(board);
      return;
    }
    pointerDown(event);
  };

  board.pointerMove = event => {
    if (!owner) return pointerMove(event);
    if (owner.pointerId !== event.pointerId) return;
    if (board.pointer !== FreehandShape.eraser || (owner.pointerType !== 'pen' && isTwoFingerMode(board))) return cancel();
    if (owner.pointerType === 'pen' && !event.buttons && !event.pressure) return cancel();
    let samples: PointerEvent[] = [];
    try { samples = event.getCoalescedEvents?.() ?? []; } catch { /* the parent event is sufficient */ }
    for (const point of samples) sample(point);
    const last = samples[samples.length-1];
    if (last?.clientX !== event.clientX || last.clientY !== event.clientY) sample(event);
  };

  board.pointerCancel = event => {
    if (owner?.pointerId === event.pointerId) cancel();
    pointerCancel(event);
  };

  function release(event: PointerEvent) {
    if (owner?.pointerId !== event.pointerId) return false;
    sample(event);
    complete(true);
    return true;
  }
  board.pointerUp = event => { if (!release(event)) pointerUp(event); };
  board.globalPointerUp = event => { if (!release(event)) globalPointerUp(event); };
  return board;
};
