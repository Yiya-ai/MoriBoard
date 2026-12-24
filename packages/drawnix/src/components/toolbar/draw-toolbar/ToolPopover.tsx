// Adapted from Excalidraw 9743fa54 ToolPopover.tsx and Tools.tsx (MIT).
// Use Drawnix's non-modal floating layer so the first canvas contact reaches Plait.
import { useEffect, useState } from 'react';
import { PlaitBoard, PlaitPointerType } from '@plait/core';
import { useBoard } from '@plait-board/react-board';
import { Popover, PopoverContent, PopoverTrigger } from '../../popover/popover';
import { IconButton } from './IconButton';
import { SelectionIcon } from './icons';
import { LassoIcon } from '../../../../../excalidraw/ui/SceneIcons';
import { startGesture, stopGesture } from '../../../../../../src/GestureTools';
import type { useExtraTool } from '../../../../../../src/toolIndicator';
import { useI18n } from '../../../i18n';

type Props = {
  current: ReturnType<typeof useExtraTool>;
  activate: () => void;
  onPreference?: (alternate: boolean) => void;
};

export function ToolPopover({ current, activate, onPreference }: Props) {
  const board = useBoard();
  const { t } = useI18n();
  const gesture = 'lasso';
  const group = 'selection';
  const [open, setOpen] = useState(false);
  const [preferredGesture, setPreferredGesture] = useState(false);
  const active = current === gesture || (!current && board.pointer === PlaitPointerType.selection);
  const secondary = active ? current === gesture : preferredGesture;

  // Keep the grouped buttons in sync with shortcuts and the More menu.
  useEffect(() => {
    if (current && current !== gesture) setOpen(false);
    if (active && current === gesture) setPreferredGesture(true);
  }, [active, current]);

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
    { icon: SelectionIcon, title: t('toolbar.selection') },
    { icon: LassoIcon, title: '套索选择' },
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
      activate();
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen} sideOffset={16}>
      <PopoverTrigger asChild>
        <IconButton
          data-testid={'toolbar-' + group}
          data-tool-group={group}
          className={!secondary ? 'selection-pointer' : undefined}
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
        aria-label="选择工具"
      >
        {options.map(({ icon, title }, index) => (
          <IconButton
            key={index}
            className={!index ? 'selection-pointer' : undefined}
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
