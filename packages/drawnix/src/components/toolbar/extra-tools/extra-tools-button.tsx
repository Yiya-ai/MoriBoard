import { useBoard } from '@plait-board/react-board';
import { Popover, PopoverContent, PopoverTrigger } from '../../popover/popover';
import { PlaitBoard, PlaitPointerType } from '@plait/core';
import { useContext, useState } from 'react';
import { SceneMenu } from '../../../../../../src/SceneTools';
import type { useExtraTool } from '../../../../../../src/toolIndicator';
import { frameToolIcon, LassoIcon, bucketFillIcon, drawShapeToolIcon } from '../../../../../excalidraw/ui/SceneIcons';
import { ToolbarMode, WorkspaceTools } from '../../../../../../src/ToolbarMode';
import { Icon } from '../../../../../../src/icons';
import { VectorLinePointerType, VectorLineShape } from '@plait/draw';
import { drawingLineShape } from '../../../../../../src/drawingDefaults';
import { FreehandShape } from '../../../plugins/freehand/type';
import type { DrawnixPointerType } from '../../../hooks/use-drawnix';
import { handIcon, LineIcon, EraserIcon, stickyNoteToolIcon, LockedIcon, UnlockedIcon } from '../draw-toolbar/icons';
import { IconButton } from '../draw-toolbar/IconButton';
import { DotsIcon } from '../draw-toolbar/icons';
import Menu from '../../menu/menu';
import { MarkdownToDrawnixItem, MermaidToDrawnixItem } from './menu-items';
import { useI18n } from '../../../i18n';

import { ShapePicker } from '../../shape-picker';
import { MindIcon, ShapeIcon } from '../../icons';
import { ImageIcon } from '../draw-toolbar/icons';
import MenuItem from '../../menu/menu-item';
import type { DrawPointerType } from '@plait/draw';

export const ExtraToolsButton = ({current,tablet,simple,folded,showHand,locked,toggleLock,activate,onNote,onMind,onImage,onShape}:{
  current:ReturnType<typeof useExtraTool>;
  tablet:boolean; simple:boolean; folded:boolean; showHand:boolean; locked:boolean; toggleLock:()=>void;
  activate:(pointer:DrawnixPointerType)=>void; onNote?:()=>void;
  onMind:()=>void; onImage:()=>void; onShape:(pointer:DrawPointerType)=>void
}) => {
  const tools=useContext(WorkspaceTools);
  const board = useBoard();
  const { t } = useI18n();
  const container = PlaitBoard.getBoardContainer(board);
  const [appMenuOpen, setAppMenuOpen] = useState(false);
  const [shapes,setShapes]=useState(false);
  return (
    <Popover
      key={0}
      sideOffset={12}
      open={appMenuOpen}
      onOpenChange={(open) => {
        setAppMenuOpen(open);
      }}
      placement="bottom-end"
    >
      <PopoverTrigger asChild>
        <IconButton
          className="tablet-extra"
          checked={appMenuOpen||!!current||tools?.laser||((simple || folded) && board.pointer===VectorLinePointerType.vectorLine) ||
            (simple && (board.pointer===FreehandShape.eraser || board.pointer===PlaitPointerType.hand))}
          icon={current?{frame:frameToolIcon,lasso:LassoIcon,shape:drawShapeToolIcon,bucket:bucketFillIcon}[current]:DotsIcon}
          title={t('toolbar.extraTools')}
          aria-label={t('toolbar.extraTools')}
          onPointerDown={() => {
            setShapes(false);
            setAppMenuOpen(!appMenuOpen);
          }}
        />
      </PopoverTrigger>
      <PopoverContent container={container}>
        {tablet && !simple && shapes ? <ShapePicker onPointerUp={(pointer:DrawPointerType)=>{
          onShape(pointer);setAppMenuOpen(false);
        }}/> : <Menu className="mori-more" onSelect={()=>setAppMenuOpen(false)}>
          <ToolbarMode/>
          {(simple || folded || showHand) && <div className="overflow-grid">
            {showHand && <IconButton title="手形工具" aria-label="手形工具" icon={handIcon}
              checked={board.pointer===PlaitPointerType.hand} onSelect={()=>{activate(PlaitPointerType.hand);setAppMenuOpen(false)}}/>}
            {(simple || folded) && <>
              <IconButton title="直线" aria-label="直线" icon={LineIcon}
                checked={board.pointer===VectorLinePointerType.vectorLine && drawingLineShape(board)===VectorLineShape.straight}
                onSelect={()=>{activate(VectorLinePointerType.vectorLine);setAppMenuOpen(false)}}/>
              <IconButton title="橡皮擦" aria-label="橡皮擦" icon={EraserIcon}
                checked={board.pointer===FreehandShape.eraser} onSelect={()=>{activate(FreehandShape.eraser);setAppMenuOpen(false)}}/>
            </>}
            {simple && <>
              {onNote && <IconButton title="插入便签" aria-label="插入便签" icon={stickyNoteToolIcon} onSelect={()=>{onNote();setAppMenuOpen(false)}}/>}
              <IconButton title="连续绘制图形和箭头" aria-label="连续绘制图形和箭头" icon={locked?LockedIcon:UnlockedIcon} checked={locked} onSelect={toggleLock}/>
            </>}
          </div>}
          {tablet && !simple && <>
            <MenuItem icon={MindIcon} onSelect={onMind} shortcut="M">思维导图</MenuItem>
            <button type="button" className="tablet-shapes-button" onClick={()=>setShapes(true)}>{ShapeIcon} 图形与流程图</button>
          </>}
          {(tablet || simple) && <MenuItem icon={ImageIcon} onSelect={onImage} shortcut="9">插入图片</MenuItem>}
          <SceneMenu board={board} groupedSelection={tablet} laser={tools && (
            <MenuItem className="laser-command" aria-label={tools.laser?'退出激光笔':'激光笔'} icon={<Icon name="laser"/>} onSelect={tools.toggleLaser} shortcut="K">{tools.laser?'退出激光笔':'激光笔'}</MenuItem>
          )}/>
          <MermaidToDrawnixItem></MermaidToDrawnixItem>
          <MarkdownToDrawnixItem></MarkdownToDrawnixItem>
          {tools && <>
            <hr/>
            <MenuItem aria-label="查找画布文字" icon={<Icon name="search"/>} onSelect={tools.find} shortcut="Ctrl F">查找画布文字</MenuItem>
            <MenuItem icon={<Icon name="map"/>} onSelect={tools.toggleMap}>{tools.minimap?'隐藏缩略图':'显示缩略图'}</MenuItem>
            <MenuItem icon={<Icon name="help"/>} onSelect={tools.toggleHints}>{tools.hints?'隐藏操作提示':'显示操作提示'}</MenuItem>
          </>}
        </Menu>}
      </PopoverContent>
    </Popover>
  );
};
