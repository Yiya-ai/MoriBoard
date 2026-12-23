// Adapted from Excalidraw 9743fa54, components/LockButton.tsx (MIT).
import clsx from "classnames";

import { IconButton } from "./IconButton";
import { LockedIcon, UnlockedIcon } from "./icons";

type LockButtonProps = {
  title?: string;
  checked: boolean;
  onChange?(): void;
  isMobile?: boolean;
  disabled?: boolean;
};

export const LockButton = (props: LockButtonProps) => {
  return (
    <IconButton
      className={clsx("ToolIcon__lock", { "is-mobile": props.isMobile })}
      aria-keyshortcuts="Q"
      icon={props.checked ? LockedIcon : UnlockedIcon}
      checked={props.checked}
      disabled={props.disabled}
      title={`${props.title} — Q`}
      aria-label={`${props.title}`}
      data-testid="toolbar-lock"
      onSelect={() => props.onChange?.()}
    />
  );
};
