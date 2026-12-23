import { Island } from './island';
import './shape-picker.css';
import { IconButton } from './toolbar/draw-toolbar/IconButton';
import {
  RectangleIcon,
  EllipseIcon,
  TriangleIcon,
  DiamondIcon,
  ParallelogramIcon,
  RoundRectangleIcon,
  TerminalIcon,
  NoteCurlyLeftIcon,
  NoteCurlyRightIcon,
} from './icons';
import { BoardTransforms, PlaitBoard } from '@plait/core';
import React from 'react';
import { BoardCreationMode, setCreationMode } from '@plait/common';
import { BasicShapes, DrawPointerType, FlowchartSymbols, drawGeometry } from '@plait/draw';
import { useBoard } from '@plait-board/react-board';
import { Translations, useI18n } from '../i18n';

export interface ShapeProps {
  icon: React.ReactNode;
  title: string;
  pointer: DrawPointerType;
}

export const SHAPES: ShapeProps[] = [
  {
    icon: RectangleIcon,
    title: 'toolbar.shape.rectangle',
    pointer: BasicShapes.rectangle,
  },
  {
    icon: EllipseIcon,
    title: 'toolbar.shape.ellipse',
    pointer: BasicShapes.ellipse,
  },
  {
    icon: TriangleIcon,
    title: 'toolbar.shape.triangle',
    pointer: BasicShapes.triangle,
  },
  {
    icon: RoundRectangleIcon,
    title: 'toolbar.shape.roundRectangle',
    pointer: BasicShapes.roundRectangle,
  },
  {
    icon: NoteCurlyRightIcon,
    title: 'toolbar.shape.noteCurlyRight',
    pointer: FlowchartSymbols.noteCurlyRight,
  },
  {
    icon: NoteCurlyLeftIcon,
    title: 'toolbar.shape.noteCurlyLeft',
    pointer: FlowchartSymbols.noteCurlyLeft,
  },
  {
    icon: DiamondIcon,
    title: 'toolbar.shape.diamond',
    pointer: BasicShapes.diamond,
  },
  {
    icon: ParallelogramIcon,
    title: 'toolbar.shape.parallelogram',
    pointer: BasicShapes.parallelogram,
  },
  {
    icon: TerminalIcon,
    title: 'toolbar.shape.terminal',
    pointer: FlowchartSymbols.terminal,
  },
];

// Use the same geometry engine for thumbnails and editable nodes.
type SymbolType=BasicShapes | FlowchartSymbols;
const basic: [SymbolType,string][] = [
  [BasicShapes.star,'五角星'],
  [BasicShapes.pentagon,'五边形'],
  [BasicShapes.hexagon,'六边形'],
  [BasicShapes.octagon,'八边形'],
  [BasicShapes.trapezoid,'梯形'],
  [BasicShapes.cross,'十字形'],
  [BasicShapes.comment,'对话框'],
  [BasicShapes.roundComment,'圆角对话框'],
  [BasicShapes.cloud,'云朵'],
  [BasicShapes.leftArrow,'向左箭头'],
  [BasicShapes.rightArrow,'向右箭头'],
  [BasicShapes.twoWayArrow,'双向箭头'],
  [BasicShapes.pentagonArrow,'五边箭头'],
  [BasicShapes.processArrow,'流程箭头'],
];
const flow: [SymbolType,string][] = [
  [FlowchartSymbols.database,'数据库'],
  [FlowchartSymbols.document,'文档'],
  [FlowchartSymbols.multiDocument,'多文档'],
  [FlowchartSymbols.predefinedProcess,'子流程'],
  [FlowchartSymbols.connector,'连接点'],
  [FlowchartSymbols.offPage,'跨页连接'],
  [FlowchartSymbols.manualInput,'手动输入'],
  [FlowchartSymbols.preparation,'准备'],
  [FlowchartSymbols.manualLoop,'人工操作'],
  [FlowchartSymbols.merge,'合并'],
  [FlowchartSymbols.delay,'延迟'],
  [FlowchartSymbols.storedData,'存储数据'],
  [FlowchartSymbols.hardDisk,'硬盘'],
  [FlowchartSymbols.internalStorage,'内部存储'],
  [FlowchartSymbols.display,'显示器'],
  [FlowchartSymbols.or,'或'],
  [FlowchartSymbols.summingJunction,'汇总'],
  [FlowchartSymbols.noteSquare,'方括号注释'],
];
function SymbolIcon({shape}:{shape:SymbolType}) {
  const board=useBoard();
  const svg=React.useRef<SVGSVGElement>(null);
  React.useEffect(()=>{
    // The active shape can mount before the editor attaches its RoughSVG renderer.
    const draw=()=>{
      if(!svg.current || !PlaitBoard.getRoughSVG(board))return;
      const icon=drawGeometry(board,{x:4,y:6,width:24,height:20},shape,{
        roughness:0,stroke:'currentColor',strokeWidth:1.7,disableMultiStroke:true,fill:'none',
      });
      svg.current.replaceChildren(icon);
    };
    if(PlaitBoard.getRoughSVG(board))return draw();
    const frame=requestAnimationFrame(draw);
    return ()=>cancelAnimationFrame(frame);
  },[board,shape]);
  return <svg aria-hidden="true" ref={svg} width="22" height="22" viewBox="0 0 32 32"/>;
}
function entries(items:[SymbolType,string][]):ShapeProps[]{
  return items.map(([pointer,title])=>({pointer,title,icon:<SymbolIcon shape={pointer}/>}));
}
const sections=[
  {label:'常用图形',items:SHAPES.slice()},
  {label:'基本图形',items:entries(basic)},
  {label:'流程图',items:entries(flow)},
];
SHAPES.push(...sections[1].items,...sections[2].items);

export type ShapePickerProps = {
  onPointerUp: (pointer: DrawPointerType) => void;
};

const aliases: Record<string, string> = {
  rectangle: '矩形 正方形 处理 process',
  ellipse: '椭圆 圆形 circle',
  diamond: '判断 决策 decision',
  parallelogram: '数据 输入 输出 data',
};

export const ShapePicker: React.FC<ShapePickerProps> = ({ onPointerUp }) => {
  const board = useBoard();
  const { t } = useI18n();
  const [query, setQuery] = React.useState('');
  const search = query.trim().toLowerCase();
  const groups = sections.map(({ label, items }) => ({
    label,
    items: items.map(shape => ({
      ...shape,
      title: shape.title.startsWith('toolbar.') ? t(shape.title as keyof Translations) : shape.title,
    })).filter(({ pointer, title }) =>
      [label, title, pointer, aliases[pointer] || ''].join(' ').toLowerCase().includes(search)
    ),
  })).filter(group => group.items.length);
  const choose = (pointer: DrawPointerType) => {
    setCreationMode(board, BoardCreationMode.drawing);
    BoardTransforms.updatePointerType(board, pointer);
    onPointerUp(pointer);
  };
  return (
    <Island padding={1}>
      <div className="symbol-library">
        <div className="symbol-search">
          <input type="search" aria-label="搜索图形" placeholder="搜索图形或流程符号"
            value={query} onChange={event => setQuery(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing && groups.length) {
                event.preventDefault();
                choose(groups[0].items[0].pointer);
              }
            }}
          />
        </div>
        {!groups.length && <p role="status">未找到匹配的图形</p>}
        {groups.map(({ label, items }) => (
          <section key={label} aria-label={label}>
            <h4>{label}</h4>
            <div className="symbol-grid">
              {items.map(({ pointer, icon, title }) => (
                <IconButton key={pointer} checked={PlaitBoard.isPointer(board, pointer)}
                  icon={icon} title={title} aria-label={title}
                  onPointerDown={pointerType => {
                    // Only mouse drag-to-create can start before release. A finger may scroll.
                    if (pointerType !== 'mouse') return;
                    setCreationMode(board, BoardCreationMode.dnd);
                    BoardTransforms.updatePointerType(board, pointer);
                  }}
                  onPointerUp={() => choose(pointer)}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
    </Island>
  );
};
