import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { useBoard } from '@plait-board/react-board';
import { PlaitBoard, toHostPoint, toViewBoxPoint, WritableClipboardOperationType } from '@plait/core';
import { sticky } from '../../../../../../src/scene';
import { stickyNoteToolIcon } from './icons';
import { IconButton } from './IconButton';

export function StickyButton({ insertNote }: { insertNote: () => void }) {
  const board = useBoard();
  const start = useRef<{id:number; x:number; y:number; moved:boolean} | null>(null);
  const [preview, setPreview] = useState<{x:number; y:number} | null>(null);
  function cancel() {
    start.current = null;
    setPreview(null);
  }
  useEffect(() => {
    function escape(e: KeyboardEvent) { if (e.key === 'Escape') cancel(); }
    window.addEventListener('keydown', escape);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('keydown', escape);
      window.removeEventListener('blur', cancel);
    };
  }, []);
  function drop(e: PointerEvent<HTMLButtonElement>) {
    const origin = start.current;
    if (origin?.id !== e.pointerId) return;
    cancel();
    if (PlaitBoard.isReadonly(board)) return;
    if (!origin.moved && Math.hypot(e.clientX-origin.x,e.clientY-origin.y) <= 8) return insertNote();
    const target = document.elementFromPoint(e.clientX, e.clientY);
    if (!target || !PlaitBoard.getBoardContainer(board).contains(target) ||
        target.closest('.plait-board-attached, .mori-ui')) return;
    const center = toViewBoxPoint(board, toHostPoint(board, e.clientX, e.clientY));
    board.insertFragment({elements:[sticky()]}, center, WritableClipboardOperationType.paste);
  }
  return <>
    <IconButton icon={stickyNoteToolIcon} title="插入便签 · 拖到画布定位 — N"
      className="insert-note" aria-label="插入便签" keyBindingLabel="N" aria-keyshortcuts="N"
      style={{touchAction:'none'}}
      onPointerDownCapture={e => {
        if (e.button || !e.isPrimary) return;
        start.current = {id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        const origin = start.current;
        if (origin?.id !== e.pointerId) return;
        if (Math.hypot(e.clientX-origin.x,e.clientY-origin.y) > 8) origin.moved = true;
        if (origin.moved) setPreview({x:e.clientX,y:e.clientY});
      }}
      onPointerUpCapture={drop}
      onLostPointerCapture={e => { if (e.pointerId === start.current?.id) cancel(); }}
      onClickCapture={e => { if (!e.detail) insertNote(); }} />
    {preview && createPortal(<div aria-hidden className="mori-note-preview" style={{
      left:preview.x,top:preview.y,width:204*board.viewport.zoom,height:136*board.viewport.zoom,
    }}/>, document.body)}
  </>;
}
