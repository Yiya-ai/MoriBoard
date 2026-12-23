import { IconButton } from './toolbar/draw-toolbar/IconButton';
import { StraightArrowIcon, ElbowArrowIcon, CurveArrowIcon } from './icons';
import { useBoard } from '@plait-board/react-board';
import { Translations, useI18n } from '../i18n';
import { BoardTransforms, PlaitBoard } from '@plait/core';
import React from 'react';
import { BoardCreationMode, setCreationMode } from '@plait/common';
import { ArrowLineShape, DrawPointerType } from '@plait/draw';

export interface ArrowProps {
  icon: React.ReactNode;
  title: string;
  pointer: ArrowLineShape;
}

export const ARROWS: ArrowProps[] = [
  {
    icon: StraightArrowIcon,
    title: 'toolbar.arrow.straight',
    pointer: ArrowLineShape.straight,
  },
  {
    icon: ElbowArrowIcon,
    title: 'toolbar.arrow.elbow',
    pointer: ArrowLineShape.elbow,
  },
  {
    icon: CurveArrowIcon,
    title: 'toolbar.arrow.curve',
    pointer: ArrowLineShape.curve,
  },
];

export type ArrowPickerProps = {
  onPointerUp: (pointer: DrawPointerType) => void;
  children?: React.ReactNode;
};

export const ArrowPicker: React.FC<ArrowPickerProps> = ({ onPointerUp, children }) => {
  const board = useBoard();
  const { t } = useI18n();
  return (
    <div className="tool-popover-content plait-board-attached" role="group" aria-label="箭头路径">
      {ARROWS.map(arrow => (
        <IconButton
          key={arrow.pointer}
          checked={PlaitBoard.isPointer(board, arrow.pointer)}
          icon={arrow.icon}
          title={t(arrow.title as keyof Translations)}
          aria-label={t(arrow.title as keyof Translations)}
          onPointerUp={() => {
            setCreationMode(board, BoardCreationMode.drawing);
            BoardTransforms.updatePointerType(board, arrow.pointer);
            onPointerUp(arrow.pointer);
          }}
        />
      ))}
      {children}
    </div>
  );
};
