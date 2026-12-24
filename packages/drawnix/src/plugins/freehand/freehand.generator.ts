import { Generator } from '@plait/common';
import { PlaitBoard } from '@plait/core';
import { Freehand } from './type';
import { gaussianSmooth, getFillByElement, getStrokeColorByElement } from './utils';
import { getStrokeWidthByElement } from '@plait/draw';
import { getFreeDrawSvgPath } from './excalidraw-stroke';
import { drawClassic } from './classic-stroke';
import { normalizeDynamics } from './dynamics';
import { isNib, smoothPressure } from './nibs';
import { normalizeTip, respond } from './tip';
import { adaptiveSamples, steadyPoints, writingPressure } from './handwriting';
import { drawNib } from './nib-stroke';

export class FreehandGenerator extends Generator<Freehand> {
  private live = false;

  preview(element: Freehand) {
    this.live = true;
    try {
      this.processDrawing(element, PlaitBoard.getElementTopHost(this.board));
    } finally {
      this.live = false;
    }
    // Persisted elements receive opacity on the Plait parent in refreshInk.
    if (this.g && typeof element.opacity === 'number') this.g.setAttribute('opacity', String(element.opacity));
  }

  draw(element: Freehand): SVGGElement {
    if (element.moriRegion && element.points.length > 2) {
      // Excalidraw bucket fill rings contain doubled bridges to islands.
      // Preserve every vertex and avoid smoothing across those bridges.
      const ns = 'http://www.w3.org/2000/svg';
      const group = document.createElementNS(ns, 'g');
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('data-mori-region', '');
      path.setAttribute('d', 'M' + element.points.join('L') + 'Z');
      path.setAttribute('fill-rule', 'evenodd');
      const color = getFillByElement(this.board, element);
      if (element.moriFill === 'hachure' || element.moriFill === 'cross-hatch') {
        // Tile once instead of creating a potentially unbounded number of
        // individual lines. The SVG fill rule clips the tile to every island.
        const defs = document.createElementNS(ns, 'defs');
        const pattern = document.createElementNS(ns, 'pattern');
        pattern.id = 'region-' + Math.random().toString(36).slice(2);
        pattern.setAttribute('patternUnits', 'userSpaceOnUse');
        pattern.setAttribute('width', '8');
        pattern.setAttribute('height', '8');
        const lines = document.createElementNS(ns, 'path');
        lines.setAttribute('d', 'M-1 7L1 9M-1 -1L9 9M7 -1L9 1' +
          (element.moriFill === 'cross-hatch' ? 'M-1 1L1 -1M-1 9L9 -1M7 9L9 7' : ''));
        lines.setAttribute('stroke', color);
        lines.setAttribute('stroke-width', '1.25');
        lines.setAttribute('fill', 'none');
        lines.setAttribute('data-mori-hatch', element.moriFill);
        pattern.appendChild(lines);
        defs.appendChild(pattern);
        group.appendChild(defs);
        path.setAttribute('fill', 'url(#' + pattern.id + ')');
      } else {
        path.setAttribute('fill', color);
      }
      path.setAttribute('stroke', 'none');
      group.appendChild(path);
      return group;
    }
    const tip = element.moriPressure !== 'constant' ? normalizeTip(element.moriTip) : undefined;
    const adaptive = element.moriInkVersion === 2 && element.moriAdaptiveInk === true;
    if (adaptive) {
      const { smoothing, streamline } = normalizeDynamics(element.moriBrush === 'classic', element.moriDynamics);
      // Classic already applies streamline while capturing screen coordinates.
      const amount = element.moriBrush === 'classic' ? smoothing : 1-(1-smoothing)*(1-streamline);
      const line = steadyPoints(element.points,amount);
      const values = element.moriPressure === 'constant' ? undefined : element.pressures;
      element = {...element, ...adaptiveSamples(line,values,smoothing,getStrokeWidthByElement(element),!this.live)};
    } else if (element.moriInkVersion === 2) {
      const { smoothing } = normalizeDynamics(element.moriBrush === 'classic', element.moriDynamics);
      const { points, pressures } = element;
      element = {
        ...element,
        points: steadyPoints(points,smoothing),
        pressures: pressures?.length === points.length && element.moriPressure !== 'constant'
          ? writingPressure(points,pressures,smoothing,getStrokeWidthByElement(element),!this.live,!!tip)
          : pressures,
      };
    } else if (element.moriInkVersion === 1 && element.pressures?.length === element.points.length) {
      const { smoothing } = normalizeDynamics(element.moriBrush === 'classic', element.moriDynamics);
      element = { ...element, pressures: smoothPressure(element.pressures, smoothing) };
    }
    if (tip && element.pressures?.length === element.points.length) {
      element = {...element, pressures: respond(element.pressures,tip.sensitivity,!this.live)};
    }
    if (element.moriBrush === 'classic') {
      const g = drawClassic(this.board, element.moriPressure === 'constant' && element.pressures
        ? { ...element, pressures: undefined } : element, tip, this.live);
      g.setAttribute('data-mori-brush', 'classic');
      return g;
    }
    const ns = 'http://www.w3.org/2000/svg';
    const group = document.createElementNS(ns, 'g');
    const fill = getFillByElement(this.board, element);
    const points = element.points;
    if (fill && fill !== 'none' && fill !== 'transparent' && points.length > 2) {
      // Preserve Drawnix closed-shape fill and its color editing behavior.
      group.appendChild(
        PlaitBoard.getRoughSVG(this.board).curve(gaussianSmooth(points, 1, 3), {
          stroke: 'none',
          fill,
          fillStyle: 'solid',
        }),
      );
    }
    if (isNib(element.moriNib)) {
      drawNib(group, element, element.moriNib, getStrokeColorByElement(this.board,element), getStrokeWidthByElement(element),tip,this.live);
      return group;
    }
    const path = document.createElementNS(ns, 'path');
    const constant = element.moriPressure === 'constant';
    const pressures = !constant && element.pressures?.length === points.length ? element.pressures : [];
    const d = getFreeDrawSvgPath({
      points,
      pressures,
      strokeWidth: getStrokeWidthByElement(element),
      simulatePressure: pressures.length === 0,
      tip, live:this.live, adaptive,
      strokeOptions: {
        ...normalizeDynamics(false, element.moriDynamics),
        variability: constant ? 'constant' : 'variable',
      },
    });
    path.setAttribute('d', d);
    if (constant) path.setAttribute('data-mori-pressure', 'constant');
    if (pressures.length) path.setAttribute('data-pen-stroke', 'true');
    path.setAttribute('fill', getStrokeColorByElement(this.board, element));
    path.setAttribute('stroke', 'none');
    group.appendChild(path);
    return group;
  }

  canDraw(_element: Freehand): boolean {
    return true;
  }
}
