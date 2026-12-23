// Adapted from Excalidraw 9743fa54, components/IconButton.tsx (MIT).
// Drawnix starts drag-to-create on pointerdown and switches mode on pointerup.
import clsx from 'classnames';
import React, { forwardRef, useRef } from 'react';
import './toolbar.css';

interface Props extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onSelect' | 'onPointerDown' | 'onPointerUp'> {
  icon: React.ReactNode;
  checked?: boolean;
  keyBindingLabel?: string;
  'data-testid'?: string;
  onPointerDown?: (pointerType?: string) => void;
  onPointerUp?: () => void;
  onSelect?: () => void;
}

export const IconButton = forwardRef<HTMLButtonElement, Props>(
  ({ icon, checked, keyBindingLabel, className, onSelect, onPointerDown, onPointerUp, ...props }, ref) => {
    const lastPointerTypeRef = useRef<string | null>(null);
    return (
      <button
        {...props}
        className={clsx('ToolIcon', 'ToolIcon_type_toggle', 'tool-icon', className, {
          'ToolIcon--checked': checked,
        })}
        type="button"
        data-tip={props.title}
        aria-pressed={checked}
        aria-disabled={!!props.disabled}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          lastPointerTypeRef.current = event.pointerType || null;
          onPointerDown?.(event.pointerType);
        }}
        onPointerCancel={() => { lastPointerTypeRef.current = null; }}
        onPointerUp={(event) => {
          if (event.button !== 0) return;
          onPointerUp?.();
          requestAnimationFrame(() => { lastPointerTypeRef.current = null; });
        }}
        onClick={(event) => {
          // Keyboard and assistive-technology clicks have no pointer sequence.
          if (!lastPointerTypeRef.current && event.detail === 0) {
            onPointerDown?.();
            onPointerUp?.();
          }
          onSelect?.();
        }}
        ref={ref}
      >
        <div className="ToolIcon__icon tool-icon__icon" aria-hidden="true">
          {icon}
          {keyBindingLabel && (
            <span className="ToolIcon__keybinding tool-icon__keybinding">{keyBindingLabel}</span>
          )}
        </div>
      </button>
    );
  },
);
IconButton.displayName = 'IconButton';
