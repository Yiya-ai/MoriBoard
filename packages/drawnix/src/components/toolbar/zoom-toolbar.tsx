// ZoomMenu and icons adapted from Excalidraw 9743fa54 Actions.tsx and icons.tsx (MIT).
import { useBoard } from '@plait-board/react-board';
import Stack from '../stack';
import { ToolButton } from '../tool-button';
import classNames from 'classnames';
import {
  ATTACHED_ELEMENT_CLASS_NAME, BoardTransforms, PlaitBoard, getSelectedElements,
  getRectangleByElements, MIN_ZOOM, MAX_ZOOM, clampZoomLevel,
} from '@plait/core';
import { Island } from '../island';
import { Popover, PopoverContent, PopoverTrigger } from '../popover/popover';
import { useContext, useEffect, useState } from 'react';
import { WorkspaceTools } from '../../../../../src/ToolbarMode';
import { useI18n } from '../../i18n';
import './zoom-menu.css';

function icon(d: string, size = 24) {
  return <svg viewBox={`0 0 ${size} ${size}`} width="20" height="20" fill="none" stroke="currentColor"
    strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d}/></svg>;
}
const icons = {
  zoomIn: icon('M10 4.167v11.666M4.167 10h11.666', 20),
  zoomOut: icon('M5 10h10', 20),
  zoomToFit: icon('M3 9V4h6m6 0h6v5m0 6v5h-6m-6 0H3v-5'),
  zoomToFitSelectionInViewport: icon('M15 15m-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0M22 22l-3 -3M6 18h-1a2 2 0 0 1 -2 -2v-1M3 11v-1M3 6v-1a2 2 0 0 1 2 -2h1M10 3h1M15 3h1a2 2 0 0 1 2 2v1'),
  resetZoom: icon('M21 21l-6 -6M3.268 12.043a7.017 7.017 0 0 0 6.634 4.957a7.012 7.012 0 0 0 7.043 -6.131a7 7 0 0 0 -5.314 -7.672a7.021 7.021 0 0 0 -8.241 4.403M3 4v4h4'),
};

type Action = keyof typeof icons;

function applyZoom(board: PlaitBoard, action: Action) {
  if (action === 'zoomIn' || action === 'zoomOut') {
    return BoardTransforms.updateZoom(board, board.viewport.zoom + (action === 'zoomIn' ? 0.1 : -0.1));
  }
  if (action === 'resetZoom' || !board.children.length) return BoardTransforms.updateZoom(board, 1);
  const selected = action === 'zoomToFitSelectionInViewport' ? getSelectedElements(board) : [];
  // Reserve the toolbar and footer as well as the side palette. Plait's
  // 16px default inset can leave content behind the controls on tablets.
  const bounds = getRectangleByElements(board, selected.length ? selected : board.children, !selected.length);
  const { width, height } = PlaitBoard.getBoardContainer(board).getBoundingClientRect();
  // Excalidraw Shift+2 uses scale-down, so a small selection centers at actual size.
  const scale = clampZoomLevel(Math.min(1, (width - 96) / Math.max(bounds.width, 1),
    (height - 160) / Math.max(bounds.height, 1)));
  BoardTransforms.updateViewport(board, [
    bounds.x + (bounds.width - width / scale) / 2,
    bounds.y + (bounds.height - height / scale) / 2,
  ], scale);
}

export const ZoomToolbar = () => {
  const board = useBoard();
  const tools = useContext(WorkspaceTools);
  const { t } = useI18n();
  const container = PlaitBoard.getBoardContainer(board);
  const [open, setOpen] = useState(false);
  const zoom = board.viewport.zoom;
  const mod = /Mac|iPad|iPhone/.test(navigator.platform) ? '⌘' : 'Ctrl';
  const items: [Action, string, string, boolean?][] = [
    ['zoomIn', t('zoom.in').split(' — ')[0], mod + '++', zoom >= MAX_ZOOM],
    ['zoomOut', t('zoom.out').split(' — ')[0], mod + '+-', zoom <= MIN_ZOOM],
    ['zoomToFit', t('zoom.fit'), 'Shift+1'],
    ['zoomToFitSelectionInViewport', '缩放至选区', 'Shift+2'],
    ['resetZoom', t('zoom.100'), 'Shift+0'],
  ];
  useEffect(() => {
    const shortcuts: Record<string, Action> = {
      Digit0: 'resetZoom', Digit1: 'zoomToFit', Digit2: 'zoomToFitSelectionInViewport',
    };
    function onKey(event: KeyboardEvent) {
      if (event.altKey || event.isComposing || event.defaultPrevented ||
        PlaitBoard.hasBeenTextEditing(board) ||
        (event.target as Element)?.closest?.('input, textarea, select, [contenteditable=true], .mori-ui, .ex-color-popup') ||
        document.querySelector('[role=dialog][aria-modal=true]')) return;
      let action: Action | undefined;
      if (event.ctrlKey || event.metaKey) {
        if (event.code === 'Digit0') action = 'resetZoom';
        if (event.code === 'Equal') action = event.shiftKey ? 'zoomToFit' : 'zoomIn';
        if (event.code === 'NumpadAdd') action = 'zoomIn';
        if (event.code === 'Minus' || event.code === 'NumpadSubtract') action = 'zoomOut';
      } else if (event.shiftKey) action = shortcuts[event.code];
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      applyZoom(board, action);
    }
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [board]);
  return (
    <Island padding={1} className={classNames('zoom-toolbar', ATTACHED_ELEMENT_CLASS_NAME)}>
      <Stack.Row gap={1}>
        <ToolButton type="button" icon={icons.zoomOut} visible title={t('zoom.out')} aria-label={t('zoom.out')}
          onPointerUp={() => applyZoom(board, 'zoomOut')} className="zoom-out-button" />
        <Popover sideOffset={10} open={open} onOpenChange={setOpen} placement="top-start">
          <PopoverTrigger asChild>
            <button type="button" title={t('zoom.fit')} aria-label={t('zoom.fit')} data-testid="zoom-menu-trigger"
              className={classNames('zoom-menu-trigger', { active: open })} onClick={() => setOpen(!open)}>
              {Math.round(zoom * 100)}%
            </button>
          </PopoverTrigger>
          <PopoverContent container={container}>
            <div className="ex-zoom-menu" role="menu" aria-label="缩放" onKeyDown={event => {
              if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
              event.preventDefault();
              event.stopPropagation();
              const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'));
              const next = buttons.indexOf(event.target as HTMLButtonElement) + (event.key === 'ArrowDown' ? 1 : -1);
              buttons[event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 :
                (next + buttons.length) % buttons.length].focus();
            }}>
              {items.map(([action, label, shortcut, disabled]) =>
                <button key={action} role="menuitem" type="button" disabled={disabled} aria-label={label}
                  data-testid={'zoom-menu-' + action} onClick={() => { setOpen(false); applyZoom(board, action); }}>
                  {icons[action]}{label}<kbd>{shortcut}</kbd>
                </button>)}
            </div>
          </PopoverContent>
        </Popover>
        <ToolButton type="button" icon={icons.zoomIn} visible title={t('zoom.in')} aria-label={t('zoom.in')}
          onPointerUp={() => applyZoom(board, 'zoomIn')} className="zoom-in-button"/>
        {tools ? <button type="button" className="tool-icon tool-icon_type_button tool-icon_type_button--show"
          title="缩略图" aria-label="缩略图" aria-pressed={tools.minimap} data-testid="button-minimap"
          onClick={tools.toggleMap}>
          <span className="tool-icon__icon">{icon('M3 7l6 -3l6 3l6 -3v13l-6 3l-6 -3l-6 3v-13M9 4v13M15 7v13')}</span>
        </button> : <ToolButton type="button" visible icon={icons.zoomToFit} title="适应画布" aria-label="适应画布"
          onPointerUp={() => applyZoom(board, 'zoomToFit')} />}
      </Stack.Row>
    </Island>
  );
};
