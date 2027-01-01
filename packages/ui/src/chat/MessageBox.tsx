import clsx from 'clsx';
import { type CSSProperties } from 'react';
import { clampMessageIndent, MessageIndentGuides } from './MessageIndentGuides';
import { TIME_UNDER_TOOLBAR_STYLE } from './message-control';

interface Props {
  messageId?: string;
  inGame?: boolean;
  pos?: number;
  indent?: number;
  prevIndent?: number | null;
  nextIndent?: number | null;
  continued?: boolean;
  highlighted?: boolean;
  lifting?: boolean;
  disableHoverEffect?: boolean;
  handleDoubleClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
  handleContextMenu?: (e: React.MouseEvent<HTMLDivElement>) => void;
  handlePointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
  handlePointerUp?: (e: React.PointerEvent<HTMLDivElement>) => void;
  handlePointerLeave?: (e: React.PointerEvent<HTMLDivElement>) => void;
  handlePointerCancel?: (e: React.PointerEvent<HTMLDivElement>) => void;
  className?: string;
  isInGameChannel?: boolean;
  isDragging?: boolean;
  style?: React.CSSProperties;
  setRef?: (node: HTMLDivElement | null) => void;
  timestamp?: React.ReactNode;
  toolbar?: React.ReactNode;
  children: React.ReactNode;
}

export function MessageBox({
  messageId,
  inGame = false,
  pos,
  indent = 0,
  prevIndent = null,
  nextIndent = null,
  continued = false,
  highlighted = false,
  lifting = false,
  disableHoverEffect = false,
  handleContextMenu,
  handleDoubleClick,
  handlePointerDown,
  handlePointerUp,
  handlePointerLeave,
  handlePointerCancel,
  className,
  isInGameChannel = false,
  isDragging = false,
  style,
  setRef,
  timestamp,
  toolbar,
  children,
}: Props) {
  const outOfGameMessageInInGameChannel = !inGame && isInGameChannel;
  const clampedIndent = clampMessageIndent(indent);
  const boxStyle: CSSProperties | undefined =
    clampedIndent > 0 ? ({ ...style, '--message-indent': clampedIndent } as CSSProperties) : style;
  return (
    <div
      data-message-id={messageId}
      data-lifting={lifting}
      data-in-game={inGame}
      data-pos={pos}
      data-indent={clampedIndent || undefined}
      className={clsx(
        'MessageBox',
        'group/msg data relative grid grid-flow-col items-center gap-y-2 py-2',
        'message-columns',
        inGame && 'in-game-serif:font-old',
        !continued && 'irc:grid-rows-1 grid-rows-[auto_auto]',
        highlighted && 'shadow-[0_0_0_2px_var(--color-brand-strong)_inset]',
        outOfGameMessageInInGameChannel
          ? [
              'text-text-secondary msg-large:msg-large:text-base msg-large:text-base text-sm',
              !disableHoverEffect && 'hover:text-text-primary',
            ]
          : 'msg-large:text-lg msg-large:leading-7',
        inGame
          ? lifting
            ? 'bg-message-in-game-bg-hover'
            : ['bg-message-in-game-bg', !disableHoverEffect && 'hover:bg-message-in-game-bg-hover']
          : [
              lifting
                ? 'bg-message-out-of-game-bg-hover'
                : [
                    'bg-message-out-of-game-bg',
                    !disableHoverEffect && 'hover:bg-message-out-of-game-bg-hover',
                  ],
            ],
        'data-[lifting=true]:cursor-grabbing data-[lifting=true]:shadow-md',
        isDragging && 'opacity-0',
        className,
      )}
      ref={setRef}
      style={boxStyle}
      onDoubleClick={handleDoubleClick}
      onContextMenu={handleContextMenu}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      onPointerCancel={handlePointerCancel}
    >
      <MessageIndentGuides indent={clampedIndent} prevIndent={prevIndent} nextIndent={nextIndent} />
      {children}

      {timestamp != null && (
        <div
          className={clsx(
            'absolute top-1 right-2 select-none',
            TIME_UNDER_TOOLBAR_STYLE,
            continued ? 'block' : 'irc:block hidden',
          )}
        >
          {continued ? (
            <div className="irc:not-sr-only irc:pointer-events-auto pointer-events-none sr-only">
              {timestamp}
            </div>
          ) : (
            timestamp
          )}
        </div>
      )}
      {toolbar}
    </div>
  );
}
