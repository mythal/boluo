import ChevronDown from '@boluo/icons/ChevronDown';
import clsx from 'clsx';
import { type FC, type ReactNode, useId } from 'react';

export type DisclosureVariant = 'compact' | 'section';

export interface DisclosureProps {
  label: ReactNode;
  open: boolean;
  onToggle: () => void;
  variant?: DisclosureVariant;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}

export const Disclosure: FC<DisclosureProps> = ({
  label,
  open,
  onToggle,
  variant = 'compact',
  icon,
  children,
  className,
}) => {
  const contentId = useId();
  const isSection = variant === 'section';

  return (
    <div className={clsx('Disclosure', className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={onToggle}
        className={clsx(
          'focus-visible:outline-border-focus flex w-full cursor-pointer items-center justify-between gap-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2',
          isSection
            ? 'text-text-primary border-border-default hover:bg-surface-interactive-hover rounded-t-sm border-b px-1 py-2 text-base font-bold transition-colors'
            : 'text-text-secondary hover:text-text-primary hover:bg-surface-muted rounded-sm px-1 py-1 text-xs',
        )}
      >
        <span className={clsx('flex min-w-0 items-center', isSection ? 'gap-1.5' : 'gap-1')}>
          {icon}
          <span className="truncate">{label}</span>
        </span>
        <ChevronDown
          className={clsx(
            'shrink-0 transition-transform duration-100',
            isSection ? 'text-text-secondary h-4 w-4' : 'h-3.5 w-3.5',
            open && 'rotate-180',
          )}
        />
      </button>
      {open && (
        <div
          id={contentId}
          className={clsx(isSection ? 'mt-3 flex flex-col gap-2' : 'mt-1.5 space-y-1.5')}
        >
          {children}
        </div>
      )}
    </div>
  );
};
