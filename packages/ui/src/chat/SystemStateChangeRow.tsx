import Variable from '@boluo/icons/Variable';
import clsx from 'clsx';
import { type CSSProperties, type FC, type ReactNode } from 'react';
import { useIntl } from 'react-intl';
import { TIME_UNDER_TOOLBAR_STYLE } from './message-control';

export interface SystemStateChangeRowProps {
  messageId?: string;
  pos?: number;
  isLast?: boolean;
  archived?: boolean;
  highlighted?: boolean;
  lifting?: boolean;
  disableHoverEffect?: boolean;
  isDragging?: boolean;
  handlePointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
  handlePointerUp?: (e: React.PointerEvent<HTMLDivElement>) => void;
  handlePointerLeave?: (e: React.PointerEvent<HTMLDivElement>) => void;
  handlePointerCancel?: (e: React.PointerEvent<HTMLDivElement>) => void;
  className?: string;
  style?: CSSProperties;
  setRef?: (node: HTMLDivElement | null) => void;
  handle?: ReactNode;
  characterNode?: ReactNode;
  timestamp?: ReactNode;
  toolbar?: ReactNode;
  overlay?: ReactNode;
  children: ReactNode;
}

export const SystemStateChangeRow: FC<SystemStateChangeRowProps> = ({
  messageId,
  pos,
  isLast,
  archived = false,
  highlighted = false,
  lifting = false,
  disableHoverEffect = false,
  isDragging = false,
  handlePointerDown,
  handlePointerUp,
  handlePointerLeave,
  handlePointerCancel,
  className,
  style,
  setRef,
  handle,
  characterNode,
  timestamp,
  toolbar,
  overlay,
  children,
}) => {
  const intl = useIntl();
  return (
    <div
      data-message-id={messageId}
      data-lifting={lifting}
      data-pos={pos}
      data-read-position={pos}
      data-is-last={isLast}
      data-archived={archived || undefined}
      role="status"
      aria-label={intl.formatMessage({ defaultMessage: 'State change log' })}
      ref={setRef}
      style={style}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      onPointerCancel={handlePointerCancel}
      className={clsx(
        'SystemStateChangeRow group/msg border-border-subtle/70 msg-large:py-1.5 relative grid grid-cols-[1.5rem_minmax(0,1fr)] items-start gap-2 border-y py-1 pr-2 pl-2 font-sans text-sm not-italic transition-colors',
        lifting
          ? 'bg-surface-muted/90 cursor-grabbing shadow-md'
          : ['bg-surface-muted/50', !disableHoverEffect && 'hover:bg-surface-muted/80'],
        highlighted && 'shadow-[0_0_0_2px_var(--color-brand-strong)_inset]',
        isDragging && 'opacity-0',
        className,
      )}
    >
      {overlay}
      <div className="self-center">{handle}</div>
      <div className={clsx('flex min-w-0 items-start gap-2 pr-12', archived && 'opacity-60')}>
        <Variable className="text-text-muted msg-large:mt-1 msg-large:h-4 msg-large:w-4 mt-0.5 h-3.5 w-3.5 shrink-0" />
        <div
          className={clsx(
            'msg-large:text-sm flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs',
            archived && 'decoration-text-secondary line-through',
          )}
        >
          {characterNode}
          {children}
        </div>
      </div>
      {timestamp != null && (
        <div className={clsx('absolute top-1 right-2 select-none', TIME_UNDER_TOOLBAR_STYLE)}>
          {timestamp}
        </div>
      )}
      {toolbar}
    </div>
  );
};
