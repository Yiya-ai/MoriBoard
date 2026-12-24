import { preferences } from '../../../../../src/profile.ts'
import {
  PlaitBoard,
  Point,
  Transforms,
  isMainPointer,
  toHostPoint,
  toViewBoxPoint,
} from '@plait/core';
import { isDrawingMode } from '@plait/common';
import { createFreehandElement, getFreehandDrawOptions, getFreehandPointers } from './utils';
import { Freehand, FreehandShape } from './type';
import { FreehandGenerator } from './freehand.generator';
import { FreehandSmoother } from './smoother';
import { previewLead, quickWriting } from './handwriting';
import { readTip, tipDefaults } from './tip';
import { readDynamics } from './dynamics';
import { isNib, readNib } from './nibs';
import { isTwoFingerMode } from '@plait-board/react-board';

// Excalidraw 9743fa54 App.tsx (MIT): use raw positions, skip duplicate
// movement and include the release point. Plait additionally supports fills.
export const withFreehandCreate = (board: PlaitBoard) => {
  const { pointerDown, pointerMove, pointerUp, pointerCancel, globalPointerMove, globalPointerUp, touchStart } = board;
  const generator = new FreehandGenerator(board);
  let smoother: FreehandSmoother | undefined;
  const position = (x: number, y: number) => toViewBoxPoint(board, toHostPoint(board, x, y));
  const pressure = (e: PointerEvent) => {
    const p = Math.min(1, Math.max(0, e.pressure));
    return stroke?.moriBrush === 'classic' ? Math.round(1000 * p) / 1000 : p;
  };
  let stroke: Freehand | null = null;
  let origin: PointerEvent | null = null;
  let lastContact: PointerEvent | null = null;
  let leftStart = false;
  let straight = false;
  let frame: number | undefined;
  let previous: PointerEvent | null = null;
  let earlier: PointerEvent | null = null;
  let lead: Point | undefined;

  function preview() {
    frame = undefined;
    if (stroke && PlaitBoard.getHost(board)?.isConnected) {
      if (!lead) return generator.preview(stroke);
      // Draw a temporary endpoint only. The saved model, selection bounds,
      // pressure array and undo stack never see predicted coordinates.
      const points = stroke.points.slice();
      const [x,y] = points[points.length-1];
      const zoom = board.viewport.zoom;
      points[points.length-1] = [x+lead[0]/zoom,y+lead[1]/zoom];
      lead = undefined;
      generator.preview({...stroke,points});
      // Retract on the next frame if the pen has stopped moving.
      frame = requestAnimationFrame(preview);
    }
  }

  function sample(event: PointerEvent, offset: Point) {
    if (!origin || !stroke) return;
    // IDs can be reused immediately. Equal timestamps may still be distinct
    // turns of the same stroke on a reduced-precision clock.
    if (origin.pointerType === 'pen' && (event.timeStamp < origin.timeStamp ||
        (event.type === 'pointermove' && !event.buttons && !event.pressure))) return;
    if (lastContact?.clientX === event.clientX && lastContact.clientY === event.clientY) return;
    earlier = previous;
    previous = lastContact;
    lastContact = event;
    const screen: Point = [event.clientX, event.clientY];
    const filtered = stroke.moriBrush === 'classic' && event.type !== 'pointerup'
      ? smoother?.process(screen, { timestamp: event.timeStamp, pressure: stroke.pressures ? event.pressure : undefined })
      : screen;
    if (!filtered) return;
    const point = toViewBoxPoint(board, [filtered[0] + offset[0], filtered[1] + offset[1]]);
    const points = stroke.points;
    const last = points[points.length - 1];
    if (point[0] === last[0] && point[1] === last[1]) return;

    // Some pens report the mouse sentinel on initial contact, then real
    // pressure during movement. Preserve alignment for all earlier samples.
    if (origin.pointerType === 'pen' && stroke.moriPressure !== 'constant' && !stroke.pressures && event.pressure !== 0.5) {
      stroke.pressures = Array(points.length).fill(0.5);
    }
    if (Math.hypot(event.clientX - origin.clientX, event.clientY - origin.clientY) >= 8) leftStart = true;
    if (straight && points.length > 1) {
      points.pop();
      stroke.pressures?.pop();
    }
    points.push(point);
    stroke.pressures?.push(pressure(event));
    if (frame === undefined) frame = requestAnimationFrame(preview);
  }

  function collect(event: PointerEvent) {
    // One layout read per batch. Some browsers repeat the last sample as
    // the parent event, and others expose only the parent on HTTP.
    const offset = toHostPoint(board, 0, 0);
    if (origin?.pointerType === 'pen') {
      let children: PointerEvent[] = [];
      try {
        children = event.getCoalescedEvents?.() ?? [];
      } catch {
        // A restricted browser can expose the method but reject the call.
      }
      for (const child of children) sample(child, offset);
    }
    if (event.type === 'pointermove' || stroke?.moriBrush === 'classic') sample(event, offset);
    lead = undefined;
    if (stroke?.moriInkVersion === 2 && earlier && previous && lastContact &&
        event.type === 'pointermove' && (event.buttons || event.pressure) && !straight) {
      let prediction: PointerEvent | undefined;
      try { prediction = event.getPredictedEvents?.()[0]; } catch { /* Use the last real samples. */ }
      lead = previewLead(earlier,previous,lastContact,prediction);
    }
  }

  function complete(release?: PointerEvent) {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    generator.destroy();
    if (stroke && origin && release && !PlaitBoard.isReadonly(board)) {
      const points = stroke.points;
      const writing = (origin.pointerType === 'pen' || !!stroke.moriNib) &&
        (!stroke.fill || stroke.fill === 'transparent' || stroke.fill === 'none');
      const close = !writing && leftStart &&
        Math.hypot(release.clientX - origin.clientX, release.clientY - origin.clientY) < 8;
      // A stationary lift duplicates the last raw sample. Correct the
      // filtered endpoint in place rather than drawing a tiny extra hook.
      if (writing && stroke.moriBrush === 'classic' && points.length > 1) {
        points[points.length - 1] = position(release.clientX, release.clientY);
      }
      if (close || stroke.moriBrush !== 'classic' || points.length === 1) {
        const end: Point = close ? [...points[0]] : position(release.clientX, release.clientY);
        if (!close && end[0] === points[0][0] && end[1] === points[0][1]) {
          end[0] += 0.0001;
          end[1] += 0.0001;
        }
        if (straight && points.length > 1) {
          points.pop();
          stroke.pressures?.pop();
        }
        points.push(end);
        if (stroke.pressures) stroke.pressures.push(close ? stroke.pressures[0] : pressure(release));
      }
      Transforms.insertNode(board, stroke, [board.children.length]);
    }
    lead = undefined;
    earlier = previous = lastContact = origin = stroke = null;
    leftStart = false;
    smoother = undefined;
  }

  board.touchStart = (event: TouchEvent) => {
    if (PlaitBoard.isInPointer(board, getFreehandPointers()) && isDrawingMode(board)) {
      return event.preventDefault();
    }
    touchStart(event);
  };

  board.pointerDown = (event: PointerEvent) => {
    // Like Excalidraw's missing-pointer cleanup, finish an interrupted
    // contact at its own last position, even when the pen ID is reused.
    if (origin?.pointerType === 'pen' && event.pointerType === 'pen' && isMainPointer(event)) {
      complete(lastContact ?? origin);
    }
    if (!origin && !PlaitBoard.isReadonly(board) && isMainPointer(event) &&
        PlaitBoard.isInPointer(board, [FreehandShape.feltTipPen]) && isDrawingMode(board)) {
      origin = event;
      if (event.pointerType === 'pen') {
        lastContact = event;
        try {
          PlaitBoard.getHost(board).setPointerCapture(event.pointerId);
        } catch {
          // The window handlers below also cover unavailable capture.
        }
      }
      const engine = preferences.getItem('mori-brush-engine');
      const classic = engine === 'classic';
      const settings = isNib(engine) ? readNib(engine) : undefined;
      straight = !!settings?.straight;
      const precise = event.pointerType === 'pen' || event.pointerType === 'touch';
      const options = getFreehandDrawOptions(board, precise && !classic && !settings, settings?.presets);
      stroke = createFreehandElement(FreehandShape.feltTipPen, [position(event.clientX,event.clientY)], options);
      stroke.moriDynamics = settings?.dynamics ?? readDynamics(classic, precise);
      if (event.pointerType === 'pen') {
        stroke.moriInkVersion = quickWriting(engine) ? 2 : 1;
        if (stroke.moriInkVersion === 2) stroke.moriAdaptiveInk = true;
      }
      if (settings) {
        stroke.moriNib = settings.nib;
        if (settings.pattern !== 'solid') stroke.moriPattern = settings.pattern;
      }
      if (classic) {
        stroke.moriBrush = 'classic';
        smoother = new FreehandSmoother({
          smoothing: stroke.moriDynamics.streamline, pressureSensitivity: 0.6,
          pen: event.pointerType === 'pen',
        });
        smoother.process([event.clientX,event.clientY], {timestamp:event.timeStamp});
      }
      const fill = settings?.fill ?? preferences.getItem('mori-brush-fill');
      if (fill && (fill === 'transparent' || /^#[0-9a-f]{6}$/i.test(fill))) stroke.fill = fill;
      const opacity = settings?.opacity ?? Number(preferences.getItem('mori-brush-opacity') ?? 100);
      if (opacity >= 0 && opacity < 100) stroke.opacity = opacity / 100;
      if (settings ? !settings.variable || settings.pattern !== 'solid' : preferences.getItem('mori-brush-pressure') === 'constant') {
        stroke.moriPressure = 'constant';
      } else if (event.pointerType === 'pen' && (event.pressure !== 0.5 || stroke.moriBrush === 'classic')) {
        stroke.pressures = [pressure(event)];
      }
      if (stroke.moriPressure !== 'constant' && (!classic || !stroke.fill || stroke.fill === 'transparent')) {
        const pen = settings?.nib ?? (classic ? 'classic' : 'excalidraw');
        const tip = readTip(pen) ?? (stroke.moriInkVersion !== 1 ? tipDefaults(pen) : undefined);
        if (tip) stroke.moriTip = tip;
      }
      // Mark the contact immediately, without waiting for motion or a lift.
      preview();
    }
    pointerDown(event);
  };

  board.pointerMove = (event: PointerEvent) => {
    if (!origin) return pointerMove(event);
    if (event.pointerId !== origin.pointerId) return;
    if (origin.pointerType !== 'pen' && isTwoFingerMode(board)) return complete();
    // A hover parent can contain the final in-contact samples of a stroke.
    collect(event);
  };

  board.globalPointerMove = (event: PointerEvent) => {
    if (origin?.pointerType === 'pen' && origin.pointerId === event.pointerId &&
        !event.composedPath().includes(PlaitBoard.getViewportContainer(board))) {
      collect(event);
    }
    globalPointerMove(event);
  };

  board.pointerCancel = (event: PointerEvent) => {
    if (origin?.pointerId === event.pointerId) complete();
    pointerCancel(event);
  };

  function release(event: PointerEvent) {
    if (origin?.pointerId !== event.pointerId) return;
    // Missing-up recovery passes a move already consumed by collect().
    // Replaying its batch would retrace the last bend of the stroke.
    if (origin.pointerType === 'pen') {
      if (event.type !== 'pointerup') return complete(lastContact ?? origin);
      collect(event);
    }
    complete(event);
  }

  board.pointerUp = (event: PointerEvent) => {
    release(event);
    pointerUp(event);
  };

  board.globalPointerUp = (event: PointerEvent) => {
    if (origin?.pointerType === 'pen') release(event);
    else if (origin?.pointerId === event.pointerId) complete();
    globalPointerUp(event);
  };

  return board;
};
