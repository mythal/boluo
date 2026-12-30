import clsx from 'clsx';
import { type CSSProperties, type DragEventHandler, type FC } from 'react';
import { MasterRule } from './MasterRule';
import { PreviewHandlePlaceHolder } from '../PreviewHandlePlaceHolder';

interface Props {
  isLast: boolean;
  inGame: boolean;
  isInGameChannel: boolean;
  isMaster?: boolean;
  id: string;
  pos: number;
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
  isMaster = false,
  id,
  pos,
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
  const style: CSSProperties = {
    transform,
    transition,
  };
  const outOfGamePreviewInInGameChannel = !inGame && isInGameChannel;
  return (
    <div
      data-id={id}
      data-pos={pos}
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
      <PreviewHandlePlaceHolder editMode={inEditMode}>{handle}</PreviewHandlePlaceHolder>
      {isDraft && (
        <div aria-hidden className="bg-draft-dots pointer-events-none absolute inset-0 -z-1" />
      )}
      {isMaster && <MasterRule />}
      {children}
    </div>
  );
};
