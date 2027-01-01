import clsx from 'clsx';
import { type CSSProperties, type DragEventHandler, type FC } from 'react';
import { PreviewHandlePlaceHolder } from '../PreviewHandlePlaceHolder';
import { clampMessageIndent, MessageIndentGuides } from './MessageIndentGuides';

interface Props {
  isLast: boolean;
  inGame: boolean;
  isInGameChannel: boolean;
  id: string;
  pos: number;
  indent?: number;
  prevIndent?: number | null;
  nextIndent?: number | null;
  ref?: React.Ref<HTMLDivElement>;
  className?: string;
  children: React.ReactNode;
  onDrop?: DragEventHandler;
  inEditMode?: boolean;
  transform?: CSSProperties['transform'];
  transition?: CSSProperties['transition'];
  isSelf?: boolean;
  onMouseEnter?: React.MouseEventHandler<HTMLDivElement>;
  onMouseLeave?: React.MouseEventHandler<HTMLDivElement>;
  isDraft?: boolean;
  /** Overrides the default handle icon. */
  handle?: React.ReactNode;
}

export const PreviewBox: FC<Props> = ({
  isLast,
  inGame,
  isInGameChannel,
  id,
  pos,
  indent = 0,
  prevIndent = null,
  nextIndent = null,
  ref,
  className,
  children,
  inEditMode = false,
  onDrop,
  transform,
  transition,
  isSelf = false,
  onMouseEnter,
  onMouseLeave,
  isDraft = true,
  handle,
}) => {
  const clampedIndent = clampMessageIndent(indent);
  const style: CSSProperties =
    clampedIndent > 0
      ? ({ transform, transition, '--message-indent': clampedIndent } as CSSProperties)
      : { transform, transition };
  const outOfGamePreviewInInGameChannel = !inGame && isInGameChannel;
  return (
    <div
      data-id={id}
      data-pos={pos}
      data-indent={clampedIndent || undefined}
      data-is-last={isLast}
      data-self={isSelf || undefined}
      className={clsx(
        'group/item relative isolate grid grid-flow-col grid-rows-[auto_auto] items-start gap-y-1 py-2',
        'message-columns irc:grid-rows-1',
        inGame ? 'bg-message-in-game-bg in-game-serif:font-old' : 'bg-message-out-of-game-bg',
        outOfGamePreviewInInGameChannel
          ? 'text-text-secondary hover:text-text-primary msg-large:text-base text-sm'
          : 'msg-large:text-lg msg-large:leading-7',
        className,
      )}
      ref={ref}
      style={style}
      onDrop={onDrop}
      onDragOver={(event) => event.preventDefault()}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <MessageIndentGuides indent={clampedIndent} prevIndent={prevIndent} nextIndent={nextIndent} />
      <PreviewHandlePlaceHolder editMode={inEditMode}>{handle}</PreviewHandlePlaceHolder>
      {isDraft && (
        <div aria-hidden className="bg-draft-dots pointer-events-none absolute inset-0 -z-1" />
      )}
      {children}
    </div>
  );
};
