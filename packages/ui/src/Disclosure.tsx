import ChevronDown from '@boluo/icons/ChevronDown';
import clsx from 'clsx';
import { type FC, type ReactNode, useId } from 'react';

export interface DisclosureProps {
  label: ReactNode;
  open: boolean;
  onToggle: () => void;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}

export const Disclosure: FC<DisclosureProps> = ({
  label,
  open,
  onToggle,
  icon,
  children,
  className,
}) => {
  const contentId = useId();
  return (
    <div className={clsx('Disclosure', className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={onToggle}
        className="text-text-secondary hover:text-text-primary hover:bg-surface-muted focus-visible:outline-border-focus flex w-full cursor-pointer items-center justify-between gap-2 rounded-sm px-1 py-1 text-left text-xs focus-visible:outline-2 focus-visible:-outline-offset-2"
      >
        <span className="flex min-w-0 items-center gap-1">
          {icon}
          <span className="truncate">{label}</span>
        </span>
        <ChevronDown
          className={clsx(
            'h-3.5 w-3.5 shrink-0 transition-transform duration-100',
            open && 'rotate-180',
          )}
        />
      </button>
      {open && (
        <div id={contentId} className="mt-1.5 space-y-1.5">
          {children}
        </div>
      )}
    </div>
  );
};
