import ChevronDown from '@boluo/icons/ChevronDown';
import ChevronUp from '@boluo/icons/ChevronUp';
import Pointer from '@boluo/icons/Pointer';
import Icon from '@boluo/ui/Icon';
import { Toast } from '@boluo/ui/Toast';
import { PingIcon } from '@boluo/ui/chat/PingIcon';
import clsx from 'clsx';
import { atom, useAtomValue, useSetAtom } from 'jotai';
import { type FC, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { useIsMobileViewport } from '../../breakpoint';
import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import {
  pingScrollRequest,
  useActiveRemotePings,
  useResolvePingNickname,
} from '../../channel-ping/hooks';
import {
  type ChannelPingEntry,
  dismissChannelMessagePingsAtom,
  dismissChannelPingAtom,
} from '../../channel-ping/store';
import { useChannel } from '../../hooks/useChannel';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import type { ChatItem } from '../../state/channel.types';
import { isMobileSidebarOpenAtom, modalPaneAtom } from '../../state/view.atoms';

interface Props {
  channelId: string;
  scroller: HTMLDivElement | null;
  chatList: ChatItem[];
  hasBottomButton?: boolean;
}

type Direction = 'up' | 'down' | 'jump';

const HEADER_OCCLUSION_PX = 28;
const BOTTOM_OCCLUSION_PX = 16;

const hasModalAtom = atom((get) => get(modalPaneAtom) != null);

const inspectTargetInScroller = (
  scroller: HTMLDivElement,
  targetMessageId: string,
  targetPos: number,
): { visible: boolean; direction: Direction } => {
  const scrollerRect = scroller.getBoundingClientRect();
  const visibleTop = scrollerRect.top + HEADER_OCCLUSION_PX;
  const visibleBottom = scrollerRect.bottom - BOTTOM_OCCLUSION_PX;

  const targetEl = scroller.querySelector<HTMLElement>(
    `[data-message-id="${CSS.escape(targetMessageId)}"]`,
  );
  if (targetEl != null) {
    const rect = targetEl.getBoundingClientRect();
    const visibleHeight = Math.min(rect.bottom, visibleBottom) - Math.max(rect.top, visibleTop);
    const minRequired = Math.min(24, Math.max(8, rect.height * 0.35));
    if (visibleHeight >= minRequired) {
      return { visible: true, direction: 'jump' };
    }
    return {
      visible: false,
      direction: rect.top < visibleTop ? 'up' : 'down',
    };
  }

  // Fallback when virtualized out of DOM or hidden by filter: compare `pos` against visible rows.
  const rows = scroller.querySelectorAll<HTMLElement>(
    '.MessageBox[data-pos], .SystemStateChangeRow[data-pos]',
  );
  let minVisiblePos = Infinity;
  let maxVisiblePos = -Infinity;
  for (const row of rows) {
    const rect = row.getBoundingClientRect();
    if (rect.bottom <= visibleTop || rect.top >= visibleBottom) continue;
    const rawPos = row.getAttribute('data-pos');
    if (rawPos == null) continue;
    const pos = Number(rawPos);
    if (!Number.isFinite(pos)) continue;
    minVisiblePos = Math.min(minVisiblePos, pos);
    maxVisiblePos = Math.max(maxVisiblePos, pos);
  }

  if (Number.isFinite(minVisiblePos) && targetPos < minVisiblePos) {
    return { visible: false, direction: 'up' };
  }
  if (Number.isFinite(maxVisiblePos) && targetPos > maxVisiblePos) {
    return { visible: false, direction: 'down' };
  }
  return { visible: false, direction: 'jump' };
};

export const ChatContentPingBar: FC<Props> = ({
  channelId,
  scroller,
  chatList,
  hasBottomButton = false,
}) => {
  const spaceId = useChannel()?.spaceId;
  const isMobile = useIsMobileViewport();
  const hasModal = useAtomValue(hasModalAtom);
  const mobileSidebarOpen = useAtomValue(isMobileSidebarOpenAtom);
  const isObscured = hasModal || (isMobile && mobileSidebarOpen);

  const { data: currentUser } = useQueryCurrentUser();
  const activeRemotePings = useActiveRemotePings(channelId, currentUser?.id ?? null);
  const { scrollToMessageAtom } = useChannelAtoms();
  const setScrollToMessage = useSetAtom(scrollToMessageAtom);
  const dismissPing = useSetAtom(dismissChannelPingAtom);
  const dismissMessagePings = useSetAtom(dismissChannelMessagePingsAtom);

  const primary = activeRemotePings[0] ?? null;
  const extraMessageCount = useMemo(
    () => Math.max(0, new Set(activeRemotePings.map((p) => p.state.messageId)).size - 1),
    [activeRemotePings],
  );

  const [viewState, setViewState] = useState<{
    token: string;
    visible: boolean;
    direction: Direction;
  } | null>(null);

  // Key the observer setup on the target itself, not on the `primary` object (re-created on
  // every projection) or `chatList` (changes on every message), which only need a re-check.
  const targetToken = primary?.token ?? null;
  const targetMessageId = primary?.state.messageId ?? null;
  const targetPos = primary?.state.pos ?? null;
  const scheduleEvaluateRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (targetToken == null || targetMessageId == null || targetPos == null) return;
    if (scroller == null || isObscured) return;

    let rafId: number | null = null;
    // Wait until IntersectionObserver confirms the pane itself isn't clipped off-screen
    // (e.g., an off-screen column in TiledPaneLayout) before auto-dismissing.
    let paneVisible = false;
    const evaluate = () => {
      rafId = null;
      const status = inspectTargetInScroller(scroller, targetMessageId, targetPos);
      if (status.visible && paneVisible) {
        dismissMessagePings({ channelId, messageId: targetMessageId });
      }
      setViewState((prev) =>
        prev != null &&
        prev.token === targetToken &&
        prev.visible === status.visible &&
        prev.direction === status.direction
          ? prev
          : { token: targetToken, visible: status.visible, direction: status.direction },
      );
    };

    const scheduleEvaluate = () => {
      if (rafId != null) return;
      rafId = window.requestAnimationFrame(evaluate);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (entry == null) return;
        const nextVisible = entry.isIntersecting && entry.intersectionRatio >= 0.2;
        if (nextVisible === paneVisible) return;
        paneVisible = nextVisible;
        if (paneVisible) scheduleEvaluate();
      },
      { threshold: [0, 0.2] },
    );
    observer.observe(scroller);
    scheduleEvaluateRef.current = scheduleEvaluate;

    // Defer initial DOM inspection to next frame so newly rendered items have layout rects.
    scheduleEvaluate();
    scroller.addEventListener('scroll', scheduleEvaluate, { passive: true });
    return () => {
      scheduleEvaluateRef.current = null;
      observer.disconnect();
      if (rafId != null) window.cancelAnimationFrame(rafId);
      scroller.removeEventListener('scroll', scheduleEvaluate);
    };
  }, [
    channelId,
    dismissMessagePings,
    isObscured,
    scroller,
    targetMessageId,
    targetPos,
    targetToken,
  ]);

  useEffect(() => {
    scheduleEvaluateRef.current?.();
  }, [chatList]);

  const handleJump = useCallback(() => {
    if (primary == null) return;
    setScrollToMessage(pingScrollRequest(primary.state));
    dismissMessagePings({ channelId, messageId: primary.state.messageId });
  }, [channelId, dismissMessagePings, primary, setScrollToMessage]);

  const handleDismiss = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      if (primary == null) return;
      dismissPing({ channelId, token: primary.token });
    },
    [channelId, dismissPing, primary],
  );

  if (primary == null || scroller == null || spaceId == null) return null;
  if (viewState == null || viewState.token !== primary.token || viewState.visible) return null;

  return (
    <ChatContentPingBarBanner
      spaceId={spaceId}
      primary={primary}
      direction={viewState.direction}
      hasBottomButton={hasBottomButton}
      extraMessageCount={extraMessageCount}
      onJump={handleJump}
      onDismiss={handleDismiss}
    />
  );
};

const ChatContentPingBarBanner: FC<{
  spaceId: string;
  primary: ChannelPingEntry;
  direction: Direction;
  hasBottomButton: boolean;
  extraMessageCount: number;
  onJump: () => void;
  onDismiss: (e: React.MouseEvent) => void;
}> = ({ spaceId, primary, direction, hasBottomButton, extraMessageCount, onJump, onDismiss }) => {
  const resolveNickname = useResolvePingNickname(spaceId);
  const nickname = primary.state.senderName ?? resolveNickname(primary.senderId, primary.isSelf);

  const isStrong = primary.phase === 'strong';
  const directionIcon =
    direction === 'up' ? ChevronUp : direction === 'down' ? ChevronDown : Pointer;

  return (
    <Toast
      icon={<PingIcon emoji={primary.state.emoji} className="h-[18px] w-[18px]" />}
      muted={!isStrong}
      animate={isStrong}
      onClick={onJump}
      onDismiss={onDismiss}
      className={clsx(
        'ChatContentPingBar absolute left-1/2 z-30 max-w-[calc(100%-2rem)] -translate-x-1/2',
        hasBottomButton ? 'bottom-18' : 'bottom-4',
      )}
    >
      <span className={clsx('truncate', isStrong ? 'font-medium' : 'font-normal')}>
        <FormattedMessage defaultMessage="{name} marked a message" values={{ name: nickname }} />
      </span>
      {extraMessageCount > 0 && (
        <span className="text-tooltip-text-secondary shrink-0 text-sm">+{extraMessageCount}</span>
      )}
      <Icon icon={directionIcon} className="text-tooltip-text-secondary h-4 w-4 shrink-0" />
    </Toast>
  );
};
