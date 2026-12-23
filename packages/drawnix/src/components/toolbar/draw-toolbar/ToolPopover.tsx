// Adapted from Excalidraw 9743fa54 ToolPopover.tsx and Tools.tsx (MIT).
// Use Drawnix's non-modal floating layer so the first canvas contact reaches Plait.
import { useEffect, useState } from 'react';
import { PlaitBoard, PlaitPointerType } from '@plait/core';
import { useBoard } from '@plait-board/react-board';
import { FreehandShape } from '../../../plugins/freehand/type';
import { Popover, PopoverContent, PopoverTrigger } from '../../popover/popover';
import { IconButton } from './IconButton';
import { SelectionIcon, FreedrawIcon } from './icons';
import { LassoIcon, drawShapeToolIcon } from '../../../../../excalidraw/ui/SceneIcons';
import { startGesture, stopGesture } from '../../../../../../src/GestureTools';
import type { useExtraTool } from '../../../../../../src/toolIndicator';
import { useI18n } from '../../../i18n';

type MainTool = PlaitPointerType.selection | FreehandShape.feltTipPen;
type Props = {
  pointer: MainTool;
  current: ReturnType<typeof useExtraTool>;
  activate: (pointer: MainTool) => void;
  onPreference?: (alternate: boolean) => void;
};

export function ToolPopover({ pointer, current, activate, onPreference }: Props) {
  const board = useBoard();
  const { t } = useI18n();
  const selection = pointer === PlaitPointerType.selection;
  const gesture = selection ? 'lasso' : 'shape';
  const group = selection ? 'selection' : 'freedraw';
  const [open, setOpen] = useState(false);
  const [preferredGesture, setPreferredGesture] = useState(false);
  const active = current === gesture || (!current && board.pointer === pointer);
  const secondary = active ? current === gesture : preferredGesture;

  // Keep the grouped buttons in sync with shortcuts and the More menu.
  useEffect(() => {
    if (current && current !== gesture) setOpen(false);
    if (active && (current === gesture || !selection)) setPreferredGesture(current === gesture);
  }, [active, current, gesture, selection]);

  useEffect(() => {
    if (!open) return;
    // TabletInput consumes navigation touches in capture phase. Observe the
    // original press before that, without cancelling or replaying the stroke.
    const outside = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest(`[data-tool-group="${group}"]`)) setOpen(false);
    };
    const shortcut = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || (event.key.length === 1 && event.key !== ' ')) setOpen(false);
    };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('keydown', shortcut, true);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('keydown', shortcut, true);
    };
  }, [group, open]);

  const options = [
    { icon: selection ? SelectionIcon : FreedrawIcon, title: t(selection ? 'toolbar.selection' : 'toolbar.pen') },
    { icon: selection ? LassoIcon : drawShapeToolIcon, title: selection ? '套索选择' : '手绘转形状' },
  ];
  const shown = options[secondary ? 1 : 0];

  // Touch browsers may omit the click immediately following a drag. Use
  // pointerup for both levels. IconButton also forwards keyboard activation.
  function choose(alternate: boolean) {
    setPreferredGesture(alternate);
    onPreference?.(alternate);
    if (active && alternate === secondary) return;
    if (alternate) startGesture(board, gesture);
    else {
      stopGesture(board);
      activate(pointer);
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen} sideOffset={16}>
      <PopoverTrigger asChild>
        <IconButton
          data-testid={'toolbar-' + group}
          data-tool-group={group}
          className={selection && !secondary ? 'selection-pointer' : undefined}
          icon={shown.icon}
          title={shown.title}
          aria-label={shown.title}
          aria-expanded={open}
          checked={active}
          onPointerUp={() => {
            choose(secondary);
            setOpen(!open);
          }}
        />
      </PopoverTrigger>
      <PopoverContent
        container={PlaitBoard.getBoardContainer(board)}
        initialFocus={-1}
        role="group"
        className="tool-popover-content plait-board-attached"
        data-tool-group={group}
        aria-label={selection ? '选择工具' : '手绘工具'}
      >
        {options.map(({ icon, title }, index) => (
          <IconButton
            key={index}
            className={selection && !index ? 'selection-pointer' : undefined}
            icon={icon}
            title={title}
            aria-label={title}
            checked={active && secondary === !!index}
            onPointerUp={() => choose(!!index)}
          />
        ))}
      </PopoverContent>
    </Popover>
  );
}
