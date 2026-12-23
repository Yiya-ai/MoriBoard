import React, { useState } from 'react';
import { PlaitBoard } from '@plait/core';
import { Popover, PopoverContent, PopoverTrigger } from '../../popover/popover';
import { ArrowLineHandle } from '@plait/draw';
import { ArrowMarkerPicker, MarkerIcon, useArrowMarks } from '../../arrow-mark-picker';
import { IconButton } from '../draw-toolbar/IconButton';
import { useI18n } from '../../../i18n';

export type ArrowMarkButtonProps = {
  board: PlaitBoard;
  endProperty?: ArrowLineHandle;
  end: 'source' | 'target';
};

export const ArrowMarkButton: React.FC<ArrowMarkButtonProps> = ({ board, end, endProperty }) => {
  const [open, setOpen] = useState(false);
  const { t } = useI18n();
  const choices = useArrowMarks();
  if (!endProperty) return null;
  const mark = choices.find(item => item.marker === endProperty.marker) ?? choices[0];
  const title = t(end === 'source' ? 'line.source' : 'line.target') + ' — ' + mark.label;

  return (
    <Popover sideOffset={12} open={open} onOpenChange={setOpen} placement="top">
      <PopoverTrigger asChild>
        <IconButton className="property-button marker-button" icon={<MarkerIcon mark={mark} flip={end === 'source'} />}
          title={title} aria-label={title} aria-expanded={open} checked={open}
          onPointerUp={() => setOpen(!open)} />
      </PopoverTrigger>
      <PopoverContent container={PlaitBoard.getBoardContainer(board)} initialFocus={-1}>
        <ArrowMarkerPicker end={end} property={endProperty} close={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
};
