import classNames from 'classnames';
import { Island } from '../island';
import Stack from '../stack';
import { ToolButton } from '../tool-button';
import { MindIcon, ShapeIcon, ExtraToolsIcon } from '../icons';
import { IconButton } from './draw-toolbar/IconButton';
import { ToolPopover } from './draw-toolbar/ToolPopover';
import { StickyButton } from './draw-toolbar/StickyButton';
import { startGesture, stopGesture } from '../../../../../src/GestureTools';
import { LockButton } from './draw-toolbar/LockButton';
import { folded, useToolbar } from './draw-toolbar/useToolbar';
import { CanvasHints } from '../../../../../src/CanvasHints';
import { createPortal } from 'react-dom';
import { useTabletProperties } from '../../../../../src/TabletProperties';
import { TabletBrush } from '../../../../../src/TabletBrush';
import { useSimpleToolbar, WorkspaceTools } from '../../../../../src/ToolbarMode';
import { useExtraTool } from '../../../../../src/toolIndicator';
import {
  handIcon, SelectionIcon, RectangleIcon, DiamondIcon, EllipseIcon, ArrowIcon, LineIcon,
  FreedrawIcon, TextIcon, ImageIcon, EraserIcon,
} from './draw-toolbar/icons';
import { useBoard } from '@plait-board/react-board';
import {
  ATTACHED_ELEMENT_CLASS_NAME,
  clearSelectedElement, getSelectedElements, Transforms,
  BoardTransforms,
  PlaitBoard,
  PlaitPointerType,
} from '@plait/core';
import { MindPointerType } from '@plait/mind';
import { BoardCreationMode, setCreationMode } from '@plait/common';
import { ArrowLineShape, BasicShapes, DrawPointerType, VectorLinePointerType, VectorLineShape, FlowchartSymbols } from '@plait/draw';
import { FreehandPanel } from './freehand-panel/freehand-panel';
import { ShapePicker, SHAPES } from '../shape-picker';
import { ArrowPicker, ARROWS } from '../arrow-picker';
import { drawingLineShape, setDrawingLineShape } from '../../../../../src/drawingDefaults';

import React, { useEffect, useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '../popover/popover';
import { FreehandShape } from '../../plugins/freehand/type';
import {
  DrawnixFreehandPointer,
  DrawnixPointerType,
  DrawnixToolState,
  useDrawnix,
} from '../../hooks/use-drawnix';
import { ExtraToolsButton } from './extra-tools/extra-tools-button';
import { addImage } from '../../utils/image';
import { Translations, useI18n } from '../../i18n';


const curvedLineIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
    <path d="M3 17 C5 2 19 22 21 7" />
  </svg>
);

export enum PopupKey {
  'shape' = 'shape',
  'arrow' = 'arrow',
  'freehand' = 'freehand',
}

type AppToolButtonProps = {
  titleKey?: keyof Translations;
  shortcut?: string;
  title?: string;
  foldable?: boolean;
  icon: React.ReactNode;
  pointer?: DrawnixPointerType;
  key?: PopupKey | 'image' | 'extra-tools';
};

// Excalidraw Toolbar.tsx order plus Drawnix mind maps and its shape library.
export const BUTTONS: AppToolButtonProps[] = [
  { icon: handIcon, pointer: PlaitPointerType.hand, titleKey: 'toolbar.hand' },
  { icon: SelectionIcon, pointer: PlaitPointerType.selection, titleKey: 'toolbar.selection', shortcut: 'V' },
  { icon: RectangleIcon, pointer: BasicShapes.rectangle, titleKey: 'toolbar.shape.rectangle', shortcut: 'R', foldable: true },
  { icon: DiamondIcon, pointer: BasicShapes.diamond, title: '菱形 — D', shortcut: 'D', foldable: true },
  { icon: EllipseIcon, pointer: BasicShapes.ellipse, titleKey: 'toolbar.shape.ellipse', shortcut: 'O', foldable: true },
  { icon: ArrowIcon, titleKey: 'toolbar.arrow', key: PopupKey.arrow, pointer: ArrowLineShape.straight },
  { icon: LineIcon, pointer: VectorLinePointerType.vectorLine, title: '直线 · 折线双击结束 — L', shortcut: 'L', foldable: true },
  { icon: FreedrawIcon, pointer: FreehandShape.feltTipPen, titleKey: 'toolbar.pen', key: PopupKey.freehand },
  { icon: TextIcon, pointer: BasicShapes.text, titleKey: 'toolbar.text', shortcut: 'T' },
  { icon: ImageIcon, titleKey: 'toolbar.image', key: 'image', shortcut: '9' },
  { icon: EraserIcon, pointer: FreehandShape.eraser, titleKey: 'toolbar.eraser', shortcut: 'E', foldable: true },
  { icon: MindIcon, pointer: MindPointerType.mind, titleKey: 'toolbar.mind', shortcut: 'M' },
  { icon: ShapeIcon, titleKey: 'toolbar.shape', key: PopupKey.shape },
  { icon: ExtraToolsIcon, titleKey: 'toolbar.extraTools', key: 'extra-tools' },
];

// TODO provider by plait/draw
export const isArrowLinePointer = (board: PlaitBoard) => {
  return isArrowLinePointerType(board.pointer);
};

export const isShapePointer = (board: PlaitBoard) => {
  return isShapePointerType(board.pointer);
};

const isArrowLinePointerType = (pointer?: string) => {
  return Object.values(ArrowLineShape).includes(pointer as ArrowLineShape);
};

const isShapePointerType = (pointer?: string) => {
  return (
    Object.values(BasicShapes).includes(pointer as BasicShapes) ||
    Object.values(FlowchartSymbols).includes(pointer as FlowchartSymbols)
  );
};

const isShapeMenuPointer = (pointer?: string) => {
  return pointer !== BasicShapes.text && isShapePointerType(pointer);
};

const isFreehandPointer = (pointer?: string) => {
  return pointer === FreehandShape.feltTipPen || pointer === FreehandShape.eraser;
};

export const CreationToolbar = ({insertNote}: {insertNote?: () => void}) => {
  const board = useBoard();
  const current = useExtraTool(board);
  const { appState, setAppState } = useDrawnix();
  const toolState = appState.toolState;
  const { t } = useI18n();
  const { locked, setLocked, compact: foldedLayout, setPreferLasso } = useToolbar(board, insertNote);
  const simple=useSimpleToolbar();
  const compact=simple || foldedLayout;
  const tablet = useTabletProperties();
  const groupedSelection = tablet || matchMedia('(pointer: coarse)').matches;
  const container = PlaitBoard.getBoardContainer(board) ?? null;

  const [freehandOpen, setFreehandOpen] = useState(false);
  const laser = React.useContext(WorkspaceTools)?.laser;
  const [arrowOpen, setArrowOpen] = useState(false);
  const [lineOpen, setLineOpen] = useState(false);
  const lineShape = drawingLineShape(board);
  const chooseLine = (shape: VectorLineShape) => {
    setDrawingLineShape(board, shape);
    setCreationMode(board, BoardCreationMode.drawing);
    BoardTransforms.updatePointerType(board, VectorLinePointerType.vectorLine);
    updateToolState({pointer: VectorLinePointerType.vectorLine});
    setLineOpen(false);
    setArrowOpen(false);
  };
  const lineChoices = (
    <>
      <IconButton icon={LineIcon} title="直线与折线" aria-label="直线与折线"
        checked={board.pointer === VectorLinePointerType.vectorLine && lineShape === VectorLineShape.straight}
        onPointerUp={() => chooseLine(VectorLineShape.straight)} />
      <IconButton icon={curvedLineIcon} title="平滑曲线" aria-label="平滑曲线"
        checked={board.pointer === VectorLinePointerType.vectorLine && lineShape === VectorLineShape.curve}
        onPointerUp={() => chooseLine(VectorLineShape.curve)} />
    </>
  );
  const [shapeOpen, setShapeOpen] = useState(false);
  const showEraser = !tablet && !simple && compact && toolState.lastFreehandPointer === FreehandShape.eraser;
  const penPointer = showEraser ? FreehandShape.eraser : FreehandShape.feltTipPen;
  const currentShapePointer = isShapeMenuPointer(toolState.pointer)
    ? toolState.pointer
    : toolState.lastShapePointer;
  const currentArrowPointer = isArrowLinePointerType(toolState.pointer)
    ? toolState.pointer
    : toolState.lastArrowPointer;
  const lastShapeButton = SHAPES.find((shape) => shape.pointer === currentShapePointer);
  const lastArrowButton = ARROWS.find((arrow) => arrow.pointer === currentArrowPointer);

  const updateToolState = (nextToolState: Partial<DrawnixToolState>) => {
    setAppState((currentAppState) => ({
      ...currentAppState,
      toolState: {
        ...currentAppState.toolState,
        ...nextToolState,
      },
    }));
  };

  useEffect(() => {
    if (!container) {
      return;
    }
    if (toolState.pointer !== VectorLinePointerType.vectorLine) setLineOpen(false);
    if (isFreehandPointer(toolState.pointer)) {
      setFreehandOpen(true);
      setArrowOpen(false);
      setShapeOpen(false);
      return;
    }
    setFreehandOpen(false);
    if (!isArrowLinePointerType(toolState.pointer)) {
      setArrowOpen(false);
    }
    if (!isShapeMenuPointer(toolState.pointer)) {
      setShapeOpen(false);
    }
  }, [container, toolState.pointer]);

  useEffect(()=>{
    if (isFreehandPointer(toolState.pointer) && getSelectedElements(board).length) {
      clearSelectedElement(board);
      Transforms.setSelection(board,null);
    }
  },[board,toolState.pointer]);

  const onPointerDown = (pointer: DrawnixPointerType) => {
    setCreationMode(board, BoardCreationMode.dnd);
    BoardTransforms.updatePointerType(board, pointer);
    updateToolState({ pointer });
  };

  const onPointerUp = () => {
    setCreationMode(board, BoardCreationMode.drawing);
  };

  const isChecked = (button: AppToolButtonProps) => {
    return PlaitBoard.isPointer(board, button.pointer) && !arrowOpen && !shapeOpen && !freehandOpen;
  };

  const checkCurrentPointerIsFreehand = (board: PlaitBoard) => {
    return isFreehandPointer(board.pointer);
  };

  const updateFreehandSettings = (
    presetIndex: number,
    nextSettings: Partial<(typeof toolState)['freehandPresets'][number]>
  ) => {
    setAppState((currentAppState) => ({
      ...currentAppState,
      toolState: {
        ...currentAppState.toolState,
        freehandPresets: currentAppState.toolState.freehandPresets.map((preset, index) => {
          if (index !== presetIndex) {
            return preset;
          }
          return {
            ...preset,
            ...nextSettings,
          };
        }),
      },
    }));
  };

  return (
    <Island padding={1} role="toolbar" aria-label="绘图工具" className={classNames('draw-toolbar', 'App-toolbar', ATTACHED_ELEMENT_CLASS_NAME,{'simple-toolbar':simple})}>
      {/* Apply layout immediately on resize, before matchMedia updates the active tool icons. */}
      <style media={folded}>{'.drawnix .App-toolbar .ToolIcon.ToolIcon--foldable { display: none; }'}</style>
      <Stack.Row gap={1}>
        {!simple && <>
          <LockButton title="连续绘制图形和箭头" checked={locked} onChange={() => setLocked(!locked)} />
          <span className="App-toolbar__divider" aria-hidden />
        </>}
        {BUTTONS.map((button, index) => {
          if (simple && (button.foldable || button.key==='image' || button.pointer===PlaitPointerType.hand)) return null;
          if (tablet && !simple && (button.pointer===MindPointerType.mind || button.key==='image')) return null;
          if (!tablet && appState.isMobile && button.pointer === PlaitPointerType.hand) {
            return null;
          }
          if (groupedSelection && button.pointer === PlaitPointerType.selection) {
            return <ToolPopover key={index} current={current} onPreference={setPreferLasso}
              activate={() => {
                setCreationMode(board, BoardCreationMode.drawing);
                BoardTransforms.updatePointerType(board, PlaitPointerType.selection);
                updateToolState({ pointer: PlaitPointerType.selection });
              }} />;
          }
          if (tablet && button.pointer === FreehandShape.feltTipPen) {
            return <IconButton key={index} data-testid="toolbar-freedraw" data-tool-group="freedraw"
              icon={FreedrawIcon} title={t('toolbar.pen')} aria-label={t('toolbar.pen')}
              checked={!current && board.pointer === FreehandShape.feltTipPen}
              onPointerUp={() => {
                stopGesture(board);
                setCreationMode(board, BoardCreationMode.drawing);
                BoardTransforms.updatePointerType(board, FreehandShape.feltTipPen);
                updateToolState({ pointer: FreehandShape.feltTipPen, lastFreehandPointer: FreehandShape.feltTipPen });
              }} />;
          }
          if (button.key === PopupKey.freehand) {
            return (
              <Popover
                key={index}
                open={!laser && !tablet && (freehandOpen || checkCurrentPointerIsFreehand(board))}
                sideOffset={12}
                onOpenChange={(open) => {
                  setFreehandOpen(open);
                }}
              >
                <PopoverTrigger asChild>
                  <IconButton
                    checked={board.pointer === FreehandShape.feltTipPen || (showEraser && board.pointer===FreehandShape.eraser)}
                    icon={showEraser ? EraserIcon : FreedrawIcon}
                    keyBindingLabel={showEraser ? 'E' : 'P'}
                    title={t(showEraser ? 'toolbar.eraser' : 'toolbar.pen')}
                    aria-label={t(showEraser ? 'toolbar.eraser' : 'toolbar.pen')}
                    onPointerDown={() => {
                      setFreehandOpen(!freehandOpen);
                      onPointerDown(penPointer);
                      updateToolState({ lastFreehandPointer: penPointer });
                    }}
                    onPointerUp={() => {
                      onPointerUp();
                    }}
                  />
                </PopoverTrigger>
                <PopoverContent container={container} initialFocus={-1}>
                  <FreehandPanel
                    freehandPresets={toolState.freehandPresets}
                    activePresetIndex={toolState.activeFreehandPresetIndex}
                    onPresetSelect={(presetIndex: number) => {
                      updateToolState({
                        activeFreehandPresetIndex: presetIndex,
                      });
                    }}
                    onStrokeColorSelect={(presetIndex: number, strokeColor?: string) => {
                      updateFreehandSettings(presetIndex, {
                        strokeColor,
                      });
                    }}
                    onStrokeWidthSelect={(presetIndex: number, strokeWidth: number) => {
                      updateFreehandSettings(presetIndex, {
                        strokeWidth,
                      });
                    }}
                    onPointerUp={(pointer: DrawnixPointerType) => {
                      updateToolState({
                        pointer,
                        lastFreehandPointer: pointer as DrawnixFreehandPointer,
                      });
                    }}
                  ></FreehandPanel>
                </PopoverContent>
              </Popover>
            );
          }
          if (tablet && !simple && button.key === PopupKey.shape) return null;
          if (button.key === PopupKey.shape) {
            return (
              <Popover
                key={index}
                open={!laser && shapeOpen}
                sideOffset={12}
                onOpenChange={(open) => {
                  setShapeOpen(open);
                }}
              >
                <PopoverTrigger asChild>
                  <IconButton
                    checked={
                      shapeOpen ||
                      (isShapeMenuPointer(board.pointer) && (compact || !BUTTONS.some(b => b.foldable && b.pointer === board.pointer)))
                    }
                    icon={compact ? lastShapeButton?.icon || button.icon : ExtraToolsIcon}
                    title={button.titleKey ? t(button.titleKey) : 'Shape'}
                    aria-label={button.titleKey ? t(button.titleKey) : 'Shape'}
                    aria-expanded={shapeOpen}
                    onPointerUp={() => {
                      setShapeOpen(!shapeOpen);
                      if (isShapeMenuPointer(board.pointer)) {
                        BoardTransforms.updatePointerType(board, board.pointer);
                      } else {
                        updateToolState({
                          pointer: toolState.lastShapePointer,
                        });
                        setCreationMode(board, BoardCreationMode.drawing);
                        BoardTransforms.updatePointerType(board, toolState.lastShapePointer);
                      }
                    }}
                  />
                </PopoverTrigger>
                <PopoverContent container={container} initialFocus={-1}>
                  <ShapePicker
                    onPointerUp={(pointer: DrawPointerType) => {
                      setShapeOpen(false);
                      updateToolState({
                        pointer,
                        lastShapePointer: pointer,
                      });
                    }}
                  ></ShapePicker>
                </PopoverContent>
              </Popover>
            );
          }
          if (button.pointer === VectorLinePointerType.vectorLine) {
            const title = lineShape === VectorLineShape.curve ? '平滑曲线 — L' : button.title;
            return (
              <Popover key={index} open={!laser && lineOpen && !compact} sideOffset={12} onOpenChange={setLineOpen}>
                <PopoverTrigger asChild>
                  <IconButton className="ToolIcon--foldable"
                    icon={lineShape === VectorLineShape.curve ? curvedLineIcon : LineIcon}
                    keyBindingLabel="L" title={title} aria-label={title} aria-keyshortcuts="L"
                    aria-expanded={lineOpen} checked={!current && board.pointer === button.pointer}
                    onPointerUp={() => {
                      chooseLine(lineShape);
                      setLineOpen(!lineOpen);
                    }} />
                </PopoverTrigger>
                <PopoverContent container={container} initialFocus={-1}>
                  <div className="tool-popover-content plait-board-attached" role="group" aria-label="线条路径">
                    {lineChoices}
                  </div>
                </PopoverContent>
              </Popover>
            );
          }
          if (button.key === PopupKey.arrow) {
            return (
              <Popover
                key={index}
                open={!laser && arrowOpen}
                sideOffset={12}
                onOpenChange={(open) => {
                  setArrowOpen(open);
                }}
              >
                <PopoverTrigger asChild>
                  <IconButton
                    checked={arrowOpen || isArrowLinePointer(board)}
                    icon={currentArrowPointer === ArrowLineShape.straight ? ArrowIcon : lastArrowButton?.icon || button.icon}
                    keyBindingLabel="A"
                    title={button.titleKey ? t(button.titleKey) : ''}
                    aria-label={button.titleKey ? t(button.titleKey) : ''}
                    aria-keyshortcuts="A"
                    aria-expanded={arrowOpen}
                    onPointerUp={() => {
                      setArrowOpen(!arrowOpen);
                      if (isArrowLinePointer(board)) {
                        BoardTransforms.updatePointerType(board, board.pointer);
                      } else {
                        setCreationMode(board, BoardCreationMode.drawing);
                        BoardTransforms.updatePointerType(board, toolState.lastArrowPointer);
                        updateToolState({
                          pointer: toolState.lastArrowPointer,
                        });
                      }
                    }}
                  />
                </PopoverTrigger>
                <PopoverContent container={container} initialFocus={-1}>
                  <ArrowPicker
                    onPointerUp={(pointer: DrawPointerType) => {
                      setArrowOpen(false);
                      updateToolState({
                        pointer,
                        lastArrowPointer: pointer as ArrowLineShape,
                      });
                    }}
                  >
                    {compact && lineChoices}
                  </ArrowPicker>
                </PopoverContent>
              </Popover>
            );
          }
          if (button.key === 'extra-tools') {
            return (
              <React.Fragment key={index}>
                {insertNote && !simple && <StickyButton insertNote={insertNote} />}
                {tablet && !simple && <span className="App-toolbar__divider tablet-end" aria-hidden />}
                <ExtraToolsButton current={tablet && current === 'lasso' ? undefined : current}
                  tablet={tablet} simple={simple} folded={foldedLayout} locked={locked}
                  toggleLock={()=>setLocked(v=>!v)} onNote={insertNote}
                  showHand={simple || (!tablet && appState.isMobile)}
                  activate={pointer=>{
                    if (pointer === VectorLinePointerType.vectorLine) return chooseLine(VectorLineShape.straight);
                    setCreationMode(board,BoardCreationMode.drawing);
                    BoardTransforms.updatePointerType(board,pointer);
                    updateToolState({pointer,...(isFreehandPointer(pointer)?{lastFreehandPointer:pointer as DrawnixFreehandPointer}:{})});
                  }} onMind={()=>{
                  onPointerDown(MindPointerType.mind);
                  onPointerUp();
                }} onImage={()=>addImage(board)} onShape={(pointer)=>{
                  setCreationMode(board,BoardCreationMode.drawing);
                  BoardTransforms.updatePointerType(board,pointer);
                  updateToolState({pointer,lastShapePointer:pointer});
                }} />
              </React.Fragment>
            );
          }
          const title = button.titleKey ? t(button.titleKey) : button.title || '';
          const pointer = button.pointer;
          if (pointer === PlaitPointerType.selection) {
            // Excalidraw Tools.tsx SelectionToolButton: only a second physical
            // press toggles lasso. Enter, Space and assistive clicks select.
            const selected = !current && !laser && board.pointer === pointer;
            return <IconButton key={index} icon={SelectionIcon} className="selection-pointer"
              data-testid="toolbar-selection" data-tool-group="desktop-selection"
              keyBindingLabel="V" aria-keyshortcuts="V 1" title={title} aria-label={title}
              checked={selected} onPointerDown={kind => {
                if (selected && kind) startGesture(board, 'lasso');
                else {
                  stopGesture(board);
                  BoardTransforms.updatePointerType(board, pointer);
                }
                updateToolState({ pointer });
              }}/>;
          }
          if (pointer === MindPointerType.mind) {
            return (
              <React.Fragment key={index}>
                <span className="App-toolbar__divider" aria-hidden />
                <ToolButton type="radio" icon={button.icon} title={title} aria-label={title}
                  keyBindingLabel="M" checked={isChecked(button)}
                  onChange={({pointerType}) => {
                    if (!pointerType) { onPointerDown(pointer); onPointerUp(); }
                  }}
                  onPointerDown={() => onPointerDown(pointer)} onPointerUp={onPointerUp} />
              </React.Fragment>
            );
          }
          return (
            <IconButton
              key={index}
              className={classNames({'ToolIcon--foldable':button.foldable,'insert-eraser':pointer===FreehandShape.eraser})}
              icon={button.icon}
              keyBindingLabel={button.shortcut}
              aria-keyshortcuts={button.shortcut}
              title={title}
              aria-label={title}
              checked={pointer ? !current && board.pointer === pointer : undefined}
              onSelect={button.key === 'image' ? () => addImage(board) : undefined}
              onPointerDown={() => {
                if (!pointer) return;
                if (pointer === PlaitPointerType.hand) {
                  BoardTransforms.updatePointerType(board, pointer);
                  updateToolState({ pointer });
                } else if (pointer === BasicShapes.text) {
                  onPointerDown(pointer);
                } else {
                  setCreationMode(board, BoardCreationMode.drawing);
                  BoardTransforms.updatePointerType(board, pointer);
                  updateToolState({
                    pointer,
                    ...(isShapeMenuPointer(pointer) ? { lastShapePointer: pointer as DrawPointerType } : {}),
                    ...(pointer === FreehandShape.eraser ? { lastFreehandPointer: pointer } : {}),
                  });
                }
              }}
              onPointerUp={pointer === BasicShapes.text ? onPointerUp : undefined}
            />
          );
        })}
      </Stack.Row>
      <CanvasHints board={board}/>
      {tablet && container && board.pointer===FreehandShape.feltTipPen && createPortal(
        <TabletBrush board={board} presets={toolState.freehandPresets}
          index={toolState.activeFreehandPresetIndex}
          select={activeFreehandPresetIndex=>updateToolState({activeFreehandPresetIndex})}
          change={patch=>updateFreehandSettings(toolState.activeFreehandPresetIndex,patch)}/>,container)}
    </Island>
  );
};
