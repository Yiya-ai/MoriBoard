// Keep Plait's actual line generator, snapping and element format. Track fixed
// vertices separately from hover. A finger has no hover move between two taps.
import {
  BoardTransforms, createG, PlaitBoard, PlaitPointerType, type Point,
  toHostPoint, toViewBoxPoint, Transforms,
} from '@plait/core';
import { insertEditableText } from '../../../react-board/src/insertEditableText';
import { alignPoint, BasicShapes,
  VectorLinePointerType, VectorLineShape, vectorLineCreating } from '@plait/draw';
import { drawingLineShape } from '../../../../src/drawingDefaults';

const sessions = new WeakMap<PlaitBoard, {cancel: () => void; locked: boolean}>();
export function setLineMode(board: PlaitBoard, locked: boolean) {
  const session = sessions.get(board);
  if (session) {
    session.locked = locked;
    if (board.pointer !== VectorLinePointerType.vectorLine) session.cancel();
  }
}

export function withLineInput(board: PlaitBoard) {
  const {pointerDown, pointerMove, pointerCancel, globalPointerUp, globalKeyDown, dblClick} = board;
  let points: Point[] = [];
  let start: PointerEvent | undefined;
  let lastTap = -Infinity;
  let preview: SVGGElement | undefined;
  const active = () => board.pointer === VectorLinePointerType.vectorLine && !PlaitBoard.isReadonly(board);
  const world = (e: MouseEvent) => toViewBoxPoint(board, toHostPoint(board, e.clientX, e.clientY));
  const near = (a: Point, b: Point) => Math.hypot(a[0]-b[0], a[1]-b[1])*board.viewport.zoom <= 6;
  const reset = () => {
    points = [];
    start = undefined;
    lastTap = -Infinity;
    preview?.remove();
    preview = undefined;
  };
  const session = {cancel:reset, locked:false};
  sessions.set(board, session);
  function render(vertices: Point[], end: Point) {
    preview?.remove();
    preview = createG();
    const shape = drawingLineShape(board);
    if (shape === VectorLineShape.curve && vertices.length === 1) {
      // The dragged preview and the resulting editable curve share the bend.
      const [x,y] = vertices[0], [a,b] = end;
      vertices = [vertices[0], [(x+a)/2-(b-y)*.16, (y+b)/2+(a-x)*.16]];
    }
    const line = vectorLineCreating(board, shape, vertices, end, preview);
    // Plait snaps the moving point in world units. Keep exact closures and
    // don't collapse short, visible segments when the user has zoomed in.
    line.points[line.points.length-1] = end;
    return line;
  }
  function finish() {
    if (points.length < 2) return;
    const line = render(points.slice(0,-1), points[points.length-1]);
    reset();
    Transforms.insertNode(board, line, [board.children.length]);
    if (!session.locked) BoardTransforms.updatePointerType(board, PlaitPointerType.selection);
  }

  board.pointerDown = e => {
    if (board.pointer === BasicShapes.text && e.button === 0 && !PlaitBoard.isReadonly(board)) {
      reset();
      insertEditableText(board, world(e));
      return;
    }
    if (!active() || e.button !== 0) {
      if (!active()) reset();
      return pointerDown(e);
    }
    if (!start) start = e;
  };
  board.pointerMove = e => {
    if (!active()) {
      if (preview || start) reset();
      return pointerMove(e);
    }
    if (start && e.pointerId !== start.pointerId) return;
    const vertices = points.length ? points : start ? [world(start)] : [];
    if (!vertices.length) return;
    const end = world(e);
    render(vertices, vertices.length > 2 && near(end, vertices[0]) ? vertices[0] : end);
  };
  board.globalPointerUp = e => {
    if (!start || e.pointerId !== start.pointerId) return globalPointerUp(e);
    if (!active()) { reset(); return globalPointerUp(e); }
    const origin = world(start);
    const end = world(e);
    start = undefined;
    const last = points[points.length-1];
    const snap = (a: Point, b: Point) => {
      const aligned = alignPoint(a,b);
      return aligned[0] === a[0] && aligned[1] === a[1] ? b : aligned;
    };
    if (!last || !near(last, origin)) points.push(last ? snap(last,origin) : origin);
    else if (points.length > 1 && e.timeStamp - lastTap < 480) { finish(); return; }
    if (!near(origin, end)) {
      points.push(snap(points[points.length-1],end));
      finish();
    } else if (points.length > 3 && near(origin, points[0])) {
      points[points.length-1] = points[0];
      finish();
    } else {
      lastTap = e.timeStamp;
      if (points.length > 1) render(points.slice(0,-1), points[points.length-1]);
    }
  };
  board.pointerCancel = e => {
    if (start?.pointerId === e.pointerId) reset();
    pointerCancel(e);
  };
  board.dblClick = e => {
    if (active()) finish();
    else dblClick(e);
  };
  board.globalKeyDown = e => {
    if (active() && (points.length || start) && !PlaitBoard.hasBeenTextEditing(board) &&
        !(e.target as Element)?.closest?.('input,textarea,[contenteditable=true]')) {
      if (e.key === 'Escape') reset();
      if (e.key === 'Enter') { e.preventDefault(); finish(); return; }
    }
    globalKeyDown(e);
  };
  return board;
}
