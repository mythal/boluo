import { Popover } from '@boluo/ui/Popover';
import { type PopoverOptions, usePopover } from '@boluo/ui/hooks/usePopover';
import { type FC, type ReactNode, useState } from 'react';

interface EditorMenuOptions extends Pick<
  PopoverOptions,
  'triggerRef' | 'positionReference' | 'middleware' | 'nodeId' | 'hasArrow' | 'arrowMiddleware'
> {
  readonly placement: NonNullable<PopoverOptions['placement']>;
  readonly returnFocusToEditor: (() => void) | undefined;
  /** Not called by `close`. */
  readonly onOpenChange?: (open: boolean) => void;
  readonly disabled?: boolean;
}

export const useEditorMenu = ({
  returnFocusToEditor,
  onOpenChange,
  disabled = false,
  ...options
}: EditorMenuOptions) => {
  const [openState, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
    returnFocusToEditor?.();
  };
  const popover = usePopover({
    ...options,
    open: openState && !disabled,
    onOpenChange: (next, reason) => {
      onOpenChange?.(next);
      const focusMovedElsewhere = reason === 'focus-out';
      if (next) setOpen(true);
      else if (focusMovedElsewhere) setOpen(false);
      else close();
    },
    opensOnTrigger: !disabled,
  });
  return { ...popover, close };
};

interface EditorMenuProps {
  readonly menu: ReturnType<typeof useEditorMenu>;
  readonly label?: string;
  readonly className?: string;
  readonly children: ReactNode;
}

export const EditorMenu: FC<EditorMenuProps> = ({ menu, label, className, children }) => (
  <Popover
    popover={menu}
    focus="first-item"
    returnFocus={false}
    aria-label={label}
    className={className}
  >
    {children}
  </Popover>
);
