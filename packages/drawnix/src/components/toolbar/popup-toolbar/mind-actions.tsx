import { useState } from 'react';
import { PlaitBoard } from '@plait/core';
import { MindLayoutType } from '@plait/layouts';
import { getRootLayout, MindElement, MindTransforms, PlaitMind, PlaitMindBoard } from '@plait/mind';
import { ToolButton } from '../../tool-button';
import { Popover, PopoverContent, PopoverTrigger } from '../../popover/popover';
import Menu from '../../menu/menu';
import MenuItem from '../../menu/menu-item';

export const layouts = [
  { value: MindLayoutType.standard, label: '左右布局' },
  { value: MindLayoutType.right, label: '向右布局' },
  { value: MindLayoutType.left, label: '向左布局' },
  { value: MindLayoutType.downward, label: '向下布局' },
  { value: MindLayoutType.upward, label: '向上布局' },
  { value: MindLayoutType.rightBottomIndented, label: '右下缩进' },
  { value: MindLayoutType.rightTopIndented, label: '右上缩进' },
  { value: MindLayoutType.leftBottomIndented, label: '左下缩进' },
  { value: MindLayoutType.leftTopIndented, label: '左上缩进' },
];

const LayoutIcon = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="9" y="9" width="6" height="6" rx="1.5" />
    <path d="M9 12H5V5M5 12v7M15 12h4V5M19 12v7M3 5h4M3 19h4M17 5h4M17 19h4" />
  </svg>
);

const AddChildIcon = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="8" height="6" rx="1.5" />
    <path d="M7 10v7h6M18 13v8M14 17h8" />
  </svg>
);

export const MindActions = ({ board, element }: { board: PlaitBoard; element: MindElement }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const isRoot = PlaitMind.isMind(element);
  const currentLayout = isRoot ? getRootLayout(element) : undefined;

  return (
    <>
      <ToolButton
        className="property-button"
        visible
        type="icon"
        icon={AddChildIcon}
        title="添加子主题"
        aria-label="添加子主题"
        onPointerDown={({ event }) => event.preventDefault()}
        onClick={() => MindTransforms.insertChildNode(board as PlaitMindBoard, element)}
      />
      {isRoot && (
        <Popover open={menuOpen} onOpenChange={setMenuOpen} placement="bottom-start" sideOffset={8}>
          <PopoverTrigger asChild>
            <ToolButton
              className="property-button"
              visible
              type="icon"
              icon={LayoutIcon}
              selected={menuOpen}
              title="导图布局"
              aria-label="导图布局"
              onPointerDown={({ event }) => event.preventDefault()}
              onClick={() => setMenuOpen((open) => !open)}
            />
          </PopoverTrigger>
          <PopoverContent container={PlaitBoard.getBoardContainer(board)}>
            <Menu className="mind-layout-menu" onSelect={() => setMenuOpen(false)}>
              {layouts.map(({ value, label }) => (
                <MenuItem
                  key={value}
                  role="menuitemradio"
                  aria-checked={currentLayout === value}
                  aria-label={label}
                  selected={currentLayout === value}
                  onSelect={() => {
                    if (currentLayout !== value) MindTransforms.setLayout(board, value);
                  }}
                >
                  {label}
                </MenuItem>
              ))}
            </Menu>
          </PopoverContent>
        </Popover>
      )}
    </>
  );
};
