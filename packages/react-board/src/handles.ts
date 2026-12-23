// Adapted from Excalidraw 9743fa54, MIT (see LICENSE-Excalidraw).
// element/src/transformHandles.ts and excalidraw/renderer/{helpers,interactiveScene}.ts
import {
  getRectangleByElements,
  getSelectedElements,
  getSelectionAngle,
  PlaitBoard,
  PlaitPointerType,
  RectangleClient,
  rotatePoints,
  toActiveRectangleFromViewBoxRectangle,
  toScreenPointFromActivePoint,
  type Point,
} from '@plait/core';
import { ROTATE_HANDLE_DISTANCE_TO_ELEMENT, ROTATE_HANDLE_SIZE } from '@plait/common';
import './handles.css';

const transformHandleSizes = { mouse: 8, pen: 16, touch: 28 };
const DEFAULT_SELECTION_COLOR = '#6965db';
const NS = 'http://www.w3.org/2000/svg';

// The active SVG is already in screen pixels. The upstream render pass uses
// the mouse size for every device and the pointer-specific size for hit tests.
function renderTransformHandle(group: SVGGElement, board: PlaitBoard) {
  if (group.hasAttribute('data-mori-handle')) return;
  const rotation = group.classList.contains('rotate-handle');
  const bounds = group.getBBox();
  if (!bounds.width || !bounds.height) return;
  let cx = bounds.x + bounds.width / 2;
  let cy = bounds.y + bounds.height / 2;
  if (rotation) {
    const selected = getSelectedElements(board);
    if (!selected.length) return;
    const rect = toActiveRectangleFromViewBoxRectangle(board, getRectangleByElements(board, selected, false));
    // The connector sits 16px above the edge. Keep a separate tap target above it.
    cx = rect.x + rect.width / 2;
    cy = rect.y - (matchMedia('(pointer:coarse)').matches ? 48 : 32);
  } else {
    const path = group.parentElement?.querySelector<SVGPathElement>('.selection-rectangle > path');
    if (path) {
      const b = path.getBBox();
      const pad = 3.5;
      if (b.width > 1 && b.height > 1) {
        cx += cx < b.x + b.width / 2 ? -pad : pad;
        cy += cy < b.y + b.height / 2 ? -pad : pad;
        const sx = 1 + 2 * pad / b.width, sy = 1 + 2 * pad / b.height;
        path.setAttribute('transform', 'matrix('+[sx,0,0,sy,b.x*(1-sx)-pad,b.y*(1-sy)-pad].join(' ')+')');
        path.setAttribute('vector-effect', 'non-scaling-stroke');
      }
    }
  }
  const size = transformHandleSizes.mouse;
  const handle = document.createElementNS(NS, rotation ? 'circle' : 'rect');
  const attrs = rotation
    ? { cx, cy, r: size / 2 }
    : { x: cx - size / 2, y: cy - size / 2, width: size, height: size, rx: 2 };
  for (const [name, value] of Object.entries(attrs)) handle.setAttribute(name, String(value));
  handle.setAttribute('fill', '#fff');
  handle.setAttribute('stroke', DEFAULT_SELECTION_COLOR);
  handle.setAttribute('stroke-width', '1');
  group.setAttribute('data-mori-handle', rotation ? 'rotation' : 'resize');
  group.replaceChildren(handle);
}

// Plait owns active groups and replaces them during selection, resize and zoom.
// Leave its connector ports, arrow waypoints and mind-map controls untouched.
function decorate(root: SVGGElement, board: PlaitBoard) {
  const selector = 'g.resize-handle, g.rotate-handle';
  if (root.matches(selector)) renderTransformHandle(root, board);
  else root.querySelectorAll<SVGGElement>(selector).forEach(group => renderTransformHandle(group, board));
}

export function hitTransformHandle(board: PlaitBoard, event: PointerEvent) {
  if (event.button !== 0 || !PlaitBoard.isPointer(board, PlaitPointerType.selection) ||
      PlaitBoard.isReadonly(board) || PlaitBoard.hasBeenTextEditing(board)) return;
  const host = PlaitBoard.getActiveHost(board);
  const handles = host.querySelectorAll<SVGGElement>('[data-mori-handle]');
  if (!handles.length) return;
  const size = event.pointerType === 'touch' ? transformHandleSizes.touch :
    event.pointerType === 'pen' ? transformHandleSizes.pen : transformHandleSizes.mouse;
  let nearest: SVGGElement | undefined;
  let distance = Infinity;
  const center = (el: SVGGElement): Point => {
    const box = el.getBoundingClientRect();
    return [box.x + box.width / 2, box.y + box.height / 2];
  };
  for (const handle of handles) {
    const [x, y] = center(handle);
    const dx = Math.abs(event.clientX - x), dy = Math.abs(event.clientY - y);
    if (Math.max(dx, dy) <= size / 2 && dx * dx + dy * dy < distance) {
      nearest = handle;
      distance = dx * dx + dy * dy;
    }
  }
  if (!nearest) return;
  const elements = getSelectedElements(board);
  if (!elements.length) return;
  const rect = toActiveRectangleFromViewBoxRectangle(board, getRectangleByElements(board, elements, false));
  const offset = ROTATE_HANDLE_DISTANCE_TO_ELEMENT + ROTATE_HANDLE_SIZE / 2;
  // Resolve the native handle for Plait's hit test.
  const points: Point[] = nearest.dataset.moriHandle === 'rotation'
    ? [[rect.x - offset, rect.y + rect.height + offset]]
    : RectangleClient.getCornerPoints(rect);
  const [x, y] = center(nearest);
  const delta = (p: Point) => Math.hypot(x - p[0], y - p[1]);
  const point = rotatePoints(points, RectangleClient.getCenterPoint(rect), getSelectionAngle(elements))
    .map(point => toScreenPointFromActivePoint(board, point))
    .reduce((a, b) => delta(a) < delta(b) ? a : b);
  return { point, rotation: nearest.dataset.moriHandle === 'rotation',
    pivot: toScreenPointFromActivePoint(board, RectangleClient.getCenterPoint(rect)) };
}

export function installTransformHandles(board: PlaitBoard) {
  const host = PlaitBoard.getActiveHost(board);
  host.style.setProperty('--mori-selection', DEFAULT_SELECTION_COLOR);
  const observer = new MutationObserver(records => {
    for (const record of records) {
      for (const node of Array.from(record.addedNodes)) {
        if (node instanceof SVGGElement && host.contains(node)) decorate(node, board);
      }
    }
  });
  decorate(host, board);
  observer.observe(host, { childList: true, subtree: true });
  const {pointerDown,pointerMove} = board;
  let turn: {id:number; pivot:Point; offset:number} | undefined;
  function mapped(event: PointerEvent, x:number, y:number) {
    return new PointerEvent(event.type, {clientX:x,clientY:y,
      pointerId:event.pointerId, pointerType:event.pointerType, button:event.button,
      buttons:event.buttons,isPrimary:event.isPrimary,shiftKey:event.shiftKey,pressure:event.pressure,
      altKey:event.altKey,ctrlKey:event.ctrlKey,metaKey:event.metaKey,cancelable:true});
  }
  board.pointerDown = event => {
    turn = undefined;
    const hit = hitTransformHandle(board, event);
    if (!hit) return pointerDown(event);
    const {point, pivot, rotation} = hit;
    if(rotation){
      const angle = (x:number,y:number) => Math.atan2(y-pivot[1],x-pivot[0]);
      turn = {id:event.pointerId,pivot,offset:angle(...point)-angle(event.clientX,event.clientY)};
    }
    const down = mapped(event,...point);
    pointerDown(down);
    if(down.defaultPrevented)event.preventDefault();
  };
  // Preserve angular displacement while Plait rotates from its native pivot.
  board.pointerMove = event => {
    if(!turn || turn.id!==event.pointerId || !(event.buttons & 1))return pointerMove(event);
    const next = rotatePoints([[event.clientX,event.clientY]],turn.pivot,turn.offset)[0];
    const move = mapped(event,next[0],next[1]);
    pointerMove(move);
    if(move.defaultPrevented)event.preventDefault();
  };
  return () => {
    observer.disconnect();
    board.pointerMove = pointerMove;
    board.pointerDown = pointerDown;
  };
}
