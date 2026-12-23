import React from 'react';
import { useBoard } from '@plait-board/react-board';
import { PropertyTransforms } from '@plait/common';
import { ArrowLineHandle, ArrowLineMarkerType as Marker } from '@plait/draw';
import { useI18n } from '../i18n';
import { IconButton } from './toolbar/draw-toolbar/IconButton';

// None, open arrow and triangle previews adapted from Excalidraw
// packages/excalidraw/components/icons.tsx (9743fa54, MIT).
const marks = [
  { marker: Marker.none, label: '无', path: 'M7,11 H19 M25,6 L33,16 M33,6 L25,16' },
  { marker: Marker.arrow, label: '箭头', path: 'M7 11H26 M21 5L34 11L21 17L26 11Z', solid: true },
  { marker: Marker.openTriangle, label: '开放箭头', path: 'M7,11 H33 M23,5 L33,11 L23,17' },
  { marker: Marker.solidTriangle, label: '实心三角', path: 'M7,11 H23 M23,5 L35,11 L23,17 Z', solid: true },
  { marker: Marker.hollowTriangle, label: '空心三角', path: 'M7,11 H23 M23,5 L35,11 L23,17 Z' },
  { marker: Marker.sharpArrow, label: '尖箭头', path: 'M7 11H21 M19 6L35 11L19 16Q22 11 19 6Z', solid: true },
  { marker: Marker.oneSideUp, label: '上半箭头', path: 'M7 11H33L24 4' },
  { marker: Marker.oneSideDown, label: '下半箭头', path: 'M7 11H33L24 18' },
  { marker: Marker.singleSlash, label: '斜杠', path: 'M7 11H34 M23 18L31 4' },
];

export function useArrowMarks() {
  const { t } = useI18n();
  return marks.map(mark => ({
    ...mark,
    label: mark.marker === Marker.none ? t('line.none') : mark.marker === Marker.arrow ? t('line.arrow') : mark.label,
  }));
}

export function MarkerIcon({ mark, flip }: {mark: typeof marks[number]; flip: boolean}) {
  return (
    <svg viewBox="0 0 40 22" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"
      strokeLinecap="round" fill={mark.solid ? 'currentColor' : 'none'}>
      <path d={mark.path} transform={flip ? 'translate(40 0) scale(-1 1)' : undefined} />
    </svg>
  );
}

type ArrowMarkerPickerProps = {
  end: 'source' | 'target';
  property: ArrowLineHandle;
  close: () => void;
};

export const ArrowMarkerPicker: React.FC<ArrowMarkerPickerProps> = ({ end, property, close }) => {
  const board = useBoard();
  const { t } = useI18n();
  const choices = useArrowMarks();
  return (
    <div className="tool-popover-content plait-board-attached marker-options" role="group"
      aria-label={t(end === 'source' ? 'line.source' : 'line.target')}>
      {choices.map(mark => (
        <IconButton key={mark.marker} icon={<MarkerIcon mark={mark} flip={end === 'source'} />}
          title={mark.label} aria-label={mark.label} checked={(property.marker ?? Marker.none) === mark.marker}
          onPointerUp={() => {
            PropertyTransforms.setProperty(board, { [end]: { ...property, marker: mark.marker } });
            close();
          }} />
      ))}
    </div>
  );
};
