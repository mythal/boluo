import Variable from '@boluo/icons/Variable';
import clsx from 'clsx';
import { type CSSProperties, type FC, type ReactNode } from 'react';
import { useIntl } from 'react-intl';
import { TIME_UNDER_TOOLBAR_STYLE } from './message-control';
import { clampMessageIndent, MessageIndentGuides } from './MessageIndentGuides';

export interface SystemStateChangeRowProps {
  messageId?: string;
  pos?: number;
  indent?: number;
  prevIndent?: number | null;
  nextIndent?: number | null;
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
  indent = 0,
  prevIndent = null,
  nextIndent = null,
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
  const clampedIndent = clampMessageIndent(indent);
  const rowStyle: CSSProperties | undefined =
    clampedIndent > 0 ? ({ ...style, '--message-indent': clampedIndent } as CSSProperties) : style;
  return (
    <div
      data-message-id={messageId}
      data-lifting={lifting}
      data-pos={pos}
      data-indent={clampedIndent || undefined}
      data-read-position={pos}
      data-is-last={isLast}
      data-archived={archived || undefined}
      role="group"
      aria-label={intl.formatMessage({ defaultMessage: 'State change log' })}
      ref={setRef}
      style={rowStyle}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      onPointerCancel={handlePointerCancel}
      className={clsx(
        'SystemStateChangeRow group/msg border-border-subtle/70 msg-large:py-1.5 message-columns relative grid items-start gap-y-2 border-y py-1 font-sans text-sm not-italic transition-colors',
        lifting
          ? 'bg-surface-muted/90 cursor-grabbing shadow-md'
          : ['bg-surface-muted/50', !disableHoverEffect && 'hover:bg-surface-muted/80'],
        highlighted && 'shadow-[0_0_0_2px_var(--color-brand-strong)_inset]',
        isDragging && 'opacity-0',
        className,
      )}
    >
      <MessageIndentGuides
        indent={clampedIndent}
        prevIndent={prevIndent}
        nextIndent={nextIndent}
        coversRowBorders
      />
      {overlay}
      <div className="msg-large:pt-0.5">{handle}</div>
      <div
        className={clsx(
          'msg-large:text-sm flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 pr-12 text-xs',
          'irc:col-span-2 irc:grid irc:grid-cols-subgrid irc:items-start',
          archived && 'decoration-text-secondary line-through opacity-60',
        )}
      >
        <div className="irc:justify-end flex max-w-full min-w-0 items-center gap-2">
          <Variable className="text-text-muted msg-large:h-4 msg-large:w-4 h-3.5 w-3.5 shrink-0" />
          <span className="inline-flex min-w-0 items-center">
            {characterNode}
            {/* Takes the room of the colon after the names of regular messages. */}
            <span
              aria-hidden="true"
              className="irc:inline msg-large:text-lg/none invisible ml-1 hidden text-base/none"
            >
              :
            </span>
          </span>
        </div>
        <div className="irc:pl-message-indent irc:flex irc:min-h-full irc:min-w-0 irc:flex-wrap irc:items-center irc:gap-x-2 irc:gap-y-0.5 contents">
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
