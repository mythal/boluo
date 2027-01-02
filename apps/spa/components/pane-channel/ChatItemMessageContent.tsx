import { MessageComponentChanges } from './MessageComponentChanges';
import { type FC, type ReactNode, useMemo } from 'react';
import { type ParseResult } from '@boluo/interpreter';
import { Content } from './Content';
import { useKeywordHighlights } from '../documents/keyword-highlights';
import { useMember } from '../../hooks/useMember';
import { type MessageItem } from '../../state/channel.types';
import { ContentGuard } from '@boluo/ui/chat/ContentGuard';
import { stopPropagation } from '@boluo/utils/browser';
import { MessageMedia } from './MessageMedia';

export const ChatItemMessageContent: FC<{
  message: MessageItem;
  parsed: ParseResult;
  nameNode: ReactNode;
  inGameIndicator?: ReactNode;
}> = ({ message, parsed, nameNode, inGameIndicator }) => {
  const member = useMember();
  const media = useMemo(() => {
    if (message.mediaId != null) {
      return <MessageMedia className="pt-2" media={message.mediaId} />;
    } else if (message.optimisticMedia != null) {
      return <MessageMedia className="pt-2" media={message.optimisticMedia} />;
    }
  }, [message.mediaId, message.optimisticMedia]);
  const shouldGuardContent =
    message.whisperToUsers != null && (parsed.text !== '' || media != null);
  const isJustWritten =
    message.isSentInThisSession || (message.optimistic && message.senderId === member?.user.id);
  const entities = parsed.entities;
  const keywordHighlights = useKeywordHighlights(parsed);
  const isUnsent = message.failTo?.type === 'SEND';
  const highlights = isUnsent ? undefined : keywordHighlights;

  const body = useMemo(() => {
    if (parsed.text === '') return null;
    return (
      <div>
        <Content
          source={parsed.text}
          entities={entities}
          message={{
            id: message.id,
            rev: message.rev,
            hasEntryEffects: Boolean(message.hasEntryEffects),
          }}
          isAction={message.isAction ?? false}
          nameNode={nameNode}
          inGameIndicator={inGameIndicator}
          isArchived={message.folded ?? false}
          seed={message.seed}
          highlights={highlights}
          onContextMenu={stopPropagation}
          onDoubleClick={stopPropagation}
        />
      </div>
    );
  }, [
    message.folded,
    message.isAction,
    message.seed,
    message.id,
    message.rev,
    message.hasEntryEffects,
    nameNode,
    inGameIndicator,
    entities,
    highlights,
    parsed.text,
  ]);

  return (
    <ContentGuard active={shouldGuardContent} initiallyRevealed={isJustWritten}>
      {body}
      {message.hasEntryEffects &&
        !parsed.entities.some(
          (entity) => entity.type === 'ComponentReport' && entity.report.type === 'Change',
        ) && (
          <div>
            <MessageComponentChanges messageId={message.id} messageRevision={message.rev} />
          </div>
        )}
      {media}
    </ContentGuard>
  );
};
