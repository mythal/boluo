import { type FC, type RefObject, useCallback, useMemo } from 'react';
import {
  type ListRange,
  type ScrollSeekPlaceholderProps,
  Virtuoso,
  type VirtuosoHandle,
} from 'react-virtuoso';
import { type ChatItem, type PreviewItem } from '../../state/channel.types';
import { ChatContentHeader } from './ChatContentHeader';
import { useSettings } from '../../hooks/useSettings';
import { useMutateSettings } from '@boluo/hooks/useMutateSettings';
import { IsOptimisticContext } from '../../hooks/useIsOptimistic';
import { ChatItemMessage } from './ChatItemMessage';
import { SelfPreview } from './SelfPreview';
import { OthersPreview } from './OthersPreview';
import { virtualChatItemKey } from '../../hooks/useChatList';
import { isContinuousMessage } from './isContinuousMessage';
import { neverMind } from '@boluo/utils/function';

interface Props {
  firstItemIndex: number;
  onRangeStartChange: (index: number) => void;
  virtuosoRef: RefObject<VirtuosoHandle | null>;
  setScroller: (scroller: HTMLElement | Window | null) => void;
  chatList: ChatItem[];
  dragPreviews: ReadonlyMap<string, PreviewItem> | undefined;
  filteredMessagesCount: number;
  setIsScrolling: (isScrolling: boolean) => void;
  currentUserId?: string | undefined | null;
}

export interface VirtualListContext {
  filteredMessagesCount: number;
  showOmega: boolean;
  alignToBottom: boolean;
  toggleAlignToBottom: () => void;
}

export const ChatContentVirtualList: FC<Props> = (props) => {
  const settings = useSettings();
  const alignToBottom = settings.alignToBottom ?? true;
  const { trigger: updateSettings } = useMutateSettings();
  const toggleAlignToBottom = useCallback(() => {
    const nextAlignToBottom = !alignToBottom;
    void updateSettings(
      { alignToBottom: nextAlignToBottom },
      {
        optimisticData: (current) => ({
          ...(current ?? {}),
          alignToBottom: nextAlignToBottom,
        }),
      },
    ).catch(neverMind);
  }, [alignToBottom, updateSettings]);
  const {
    onRangeStartChange,
    virtuosoRef,
    chatList,
    dragPreviews,
    setScroller,
    filteredMessagesCount,
    setIsScrolling,
    currentUserId,
  } = props;
  const totalCount = chatList.length;

  const firstItemIndex = props.firstItemIndex;
  const itemContent = (logicalIndex: number, item: ChatItem) => {
    const displayIndex = logicalIndex - firstItemIndex;
    const isLast = totalCount - 1 === displayIndex;
    const continuous = isContinuousMessage(chatList[displayIndex - 1], item);

    switch (item.type) {
      case 'MESSAGE':
        return (
          <IsOptimisticContext value={item.optimistic || false}>
            <ChatItemMessage isLast={isLast} message={item} continuous={continuous} />
          </IsOptimisticContext>
        );
      case 'PREVIEW': {
        // Keep an existing remote preview's height stable for the drag measurements.
        const captured = dragPreviews?.get(item.id);
        const remotePreview = captured?.pos === item.pos ? captured : item;
        return (
          <IsOptimisticContext value={item.optimistic || false}>
            {currentUserId && item.senderId === currentUserId ? (
              <SelfPreview isLast={isLast} preview={item} />
            ) : (
              <OthersPreview isLast={isLast} preview={remotePreview} />
            )}
          </IsOptimisticContext>
        );
      }
      default:
        return <div className="p-4">Not implemented</div>;
    }
  };
  const handleRangeChange = (range: ListRange) => {
    onRangeStartChange(range.startIndex - firstItemIndex);
  };
  const showOmega = chatList.length > 32;
  const context: VirtualListContext = useMemo(
    () => ({
      filteredMessagesCount,
      showOmega,
      alignToBottom,
      toggleAlignToBottom,
    }),
    [alignToBottom, filteredMessagesCount, showOmega, toggleAlignToBottom],
  );
  return (
    <Virtuoso<ChatItem, VirtualListContext>
      className="overflow-x-hidden"
      style={{ overflowY: 'scroll', overscrollBehavior: 'none', overflowAnchor: 'none' }}
      ref={virtuosoRef}
      scrollerRef={setScroller}
      isScrolling={setIsScrolling}
      rangeChanged={handleRangeChange}
      alignToBottom={alignToBottom}
      context={context}
      components={{ Header: ChatContentHeader, ScrollSeekPlaceholder }}
      scrollSeekConfiguration={{
        enter: (velocity) => {
          return (
            Math.abs(velocity) > 1200 &&
            /* High velocity also can be triggered by load messages */
            velocity < 1600
          );
        },
        exit: (velocity) => Math.abs(velocity) < 100,
      }}
      data={chatList}
      computeItemKey={(_index, item) => virtualChatItemKey(item)}
      initialTopMostItemIndex={{ index: Math.max(0, totalCount - 1), align: 'end' }}
      increaseViewportBy={{ top: 512, bottom: 128 }}
      overscan={{ main: 128, reverse: 512 }}
      itemContent={itemContent}
      firstItemIndex={firstItemIndex}
    />
  );
};

const placeHolderColors = [
  'bg-text-subtle/30',
  'bg-text-subtle/30',
  'bg-text-subtle/50',
  'bg-text-subtle/10',
  'bg-text-subtle/30',
  'bg-text-subtle/60',
];

const ScrollSeekPlaceholder: FC<ScrollSeekPlaceholderProps> = ({ height, index }) => (
  <div
    className={`irc:pl-70 py-2 pr-4 pl-20 ${index % 2 === 0 ? 'bg-message-in-game-bg' : ''}`}
    style={{
      height,
      boxSizing: 'border-box',
      overflow: 'hidden',
    }}
  >
    <div className={`${placeHolderColors[index % placeHolderColors.length]} h-full rounded`}></div>
  </div>
);
