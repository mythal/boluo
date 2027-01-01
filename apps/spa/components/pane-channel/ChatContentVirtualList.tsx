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
import { useUpdateSettings } from '@boluo/hooks/useUpdateSettings';
import { IsOptimisticContext } from '../../hooks/useIsOptimistic';
import { ChatItemMessage } from './ChatItemMessage';
import { SelfPreview } from './SelfPreview';
import { OthersPreview } from './OthersPreview';
import { virtualChatItemKey } from '../../hooks/useChatList';
import { isContinuousMessage } from './isContinuousMessage';
import { chatItemIndent, neighborIndentForGuides } from './messageIndent';
import { MessageBox } from '@boluo/ui/chat/MessageBox';
import { MessageContentBox } from '@boluo/ui/chat/MessageContentBox';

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
  const { updateSettings } = useUpdateSettings();
  const toggleAlignToBottom = useCallback(() => {
    updateSettings({ alignToBottom: !alignToBottom });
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
    const prevItem = chatList[displayIndex - 1];
    const nextItem = chatList[displayIndex + 1];
    const continuous = isContinuousMessage(prevItem, item);
    const currentIndent = chatItemIndent(item) ?? 0;
    const prevIndent = neighborIndentForGuides(prevItem, currentIndent);
    const nextIndent = neighborIndentForGuides(nextItem, currentIndent);

    switch (item.type) {
      case 'MESSAGE':
        return (
          <IsOptimisticContext value={item.optimistic || false}>
            <ChatItemMessage
              isLast={isLast}
              message={item}
              continuous={continuous}
              prevIndent={prevIndent}
              nextIndent={nextIndent}
            />
          </IsOptimisticContext>
        );
      case 'PREVIEW': {
        // Keep an existing remote preview's height stable for the drag measurements,
        // but not its indent, which the guides of the neighbors connect to.
        const captured = dragPreviews?.get(item.id);
        const remotePreview =
          captured?.pos === item.pos
            ? { ...captured, original: item.original ?? captured.original }
            : item;
        return (
          <IsOptimisticContext value={item.optimistic || false}>
            {currentUserId && item.senderId === currentUserId ? (
              <SelfPreview
                isLast={isLast}
                preview={item}
                prevIndent={prevIndent}
                nextIndent={nextIndent}
              />
            ) : (
              <OthersPreview
                isLast={isLast}
                preview={remotePreview}
                prevIndent={prevIndent}
                nextIndent={nextIndent}
              />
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
          const speed = Math.abs(velocity);
          // History changes can produce large scroll position jumps.
          return speed > 1200 && speed < 1600;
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
  <div aria-hidden="true" className="overflow-hidden" style={{ height }}>
    <MessageBox
      inGame={index % 2 === 0}
      continued
      disableHoverEffect
      style={{ height: '100%', gridTemplateRows: 'minmax(0, 1fr)' }}
    >
      <div className="irc:col-start-3 col-start-2 grid h-full grid-rows-[minmax(0,1fr)]">
        <MessageContentBox>
          <div
            className={`${placeHolderColors[index % placeHolderColors.length]} h-full rounded`}
          />
        </MessageContentBox>
      </div>
    </MessageBox>
  </div>
);
