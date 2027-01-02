import type { Meta, StoryObj } from '@storybook/react-vite';
import { MessageBox } from '@boluo/ui/chat/MessageBox';
import { MessagePingOverlay } from '@boluo/ui/chat/MessagePingOverlay';
import { MessageHandleBox } from '@boluo/ui/chat/MessageHandleBox';
import { MessageTimeDisplay } from '@boluo/ui/chat/MessageTimeDisplay';
import { InGameIndicator } from '@boluo/ui/chat/InGameIndicator';
import { MessageContentBox } from '@boluo/ui/chat/MessageContentBox';
import { MessageNamePlate } from '@boluo/ui/chat/MessageNamePlate';
import { MessageToolbarBox } from '@boluo/ui/chat/MessageToolbarBox';
import { NameBox } from '@boluo/ui/chat/NameBox';
import { NameColon } from '@boluo/ui/chat/NameColon';
import { MessageIndentDragRuler, MessageIndentRuler } from '@boluo/ui/chat/MessageIndentRuler';
import { PreviewBox } from '@boluo/ui/chat/PreviewBox';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { type ReactNode, useRef, useState } from 'react';
import IndentDecrease from '@boluo/icons/IndentDecrease';
import IndentIncrease from '@boluo/icons/IndentIncrease';
import MoveVertical from '@boluo/icons/MoveVertical';
import PaperPlane from '@boluo/icons/PaperPlane';
import PersonRunning from '@boluo/icons/PersonRunning';
import TowerBroadcast from '@boluo/icons/TowerBroadcast';
import Whisper from '@boluo/icons/Whisper';
import Gamemaster from '@boluo/icons/Gamemaster';
import Icon from '@boluo/ui/Icon';
import { MessageToolbarButton } from '@boluo/ui/chat/MessageToolbarButton';

const defaultTimestamp = <MessageTimeDisplay createdAt={new Date('2024-07-08T10:32:00Z')} />;

const meta: Meta<typeof MessageBox> = {
  title: 'Chat/MessageBox',
  component: MessageBox,
  parameters: {
    layout: 'fullscreen',
  },
  decorators: [
    (Story) => (
      <div className="bg-pane-bg @container h-screen py-8">
        <Story />
      </div>
    ),
  ],
  args: {
    pos: 128,
    timestamp: defaultTimestamp,
  },
};

export default meta;
type Story = StoryObj<typeof MessageBox>;

interface DemoChildrenOptions {
  shouldConcealNameOnLeft?: boolean;
  name?: ReactNode;
  color?: string;
  isMaster?: boolean;
  icon?: ReactNode;
  inGameIndicator?: ReactNode;
  timestamp?: ReactNode;
  body?: ReactNode;
}

const getChildren = ({
  shouldConcealNameOnLeft = false,
  name = 'ほむら',
  color = '#3b82f6',
  isMaster = false,
  icon,
  inGameIndicator,
  timestamp = defaultTimestamp,
  body,
}: DemoChildrenOptions = {}) => (
  <>
    <MessageHandleBox>
      <MoveVertical className="inline text-xs" />
    </MessageHandleBox>
    <MessageNamePlate
      shouldConcealNameOnLeft={shouldConcealNameOnLeft}
      inGameIndicator={inGameIndicator}
      timestamp={timestamp}
    >
      <NameBox color={color} isMaster={isMaster} icon={icon} interactive>
        {name}
      </NameBox>
    </MessageNamePlate>
    <MessageContentBox>
      {body ?? (
        <span>
          希望よりも熱く、
          <br />
          絶望よりも深いもの——愛よ！
        </span>
      )}
    </MessageContentBox>
  </>
);

export const Default: Story = {
  args: {
    children: getChildren(),
  },
};

export const WithToolbar: Story = {
  args: {
    children: getChildren(),
    toolbar: (
      <MessageToolbarBox timestamp={defaultTimestamp}>
        <MessageToolbarButton>
          <PersonRunning />
        </MessageToolbarButton>
        <MessageToolbarButton>
          <TowerBroadcast />
        </MessageToolbarButton>
      </MessageToolbarBox>
    ),
  },
};

export const InGameMessageInGameChannel: Story = {
  args: {
    inGame: true,
    isInGameChannel: true,
    children: getChildren(),
  },
};

export const OutOfGameMessageInGameChannel: Story = {
  args: {
    inGame: false,
    isInGameChannel: true,
    children: getChildren({ inGameIndicator: <InGameIndicator inGame={false} /> }),
  },
};

export const InGameMessageOutOfGameChannel: Story = {
  args: {
    inGame: true,
    isInGameChannel: false,
    children: getChildren({ inGameIndicator: <InGameIndicator inGame /> }),
  },
};

export const Continued: Story = {
  args: {
    continued: true,
    children: getChildren({
      shouldConcealNameOnLeft: true,
    }),
  },
};

export const Lifting: Story = {
  args: {
    lifting: true,
    children: getChildren(),
  },
};

export const Highlighted: Story = {
  args: {
    highlighted: true,
    children: getChildren(),
  },
};

const gmIcon = <Icon icon={Gamemaster} className="inline-block h-[1em] w-[1em]" />;

const renderLayoutShowcase = (containerClassName: string, width: number, continuedNote: string) => {
  const t1 = <MessageTimeDisplay createdAt={new Date('2024-07-08T10:32:00Z')} />;
  const t2 = <MessageTimeDisplay createdAt={new Date('2024-07-08T10:33:00Z')} />;
  const t3 = <MessageTimeDisplay createdAt={new Date('2024-07-08T10:35:00Z')} edited />;
  const t4 = <MessageTimeDisplay createdAt={new Date('2024-07-08T10:36:00Z')} failed />;

  return (
    <div className="px-6">
      <div
        className={`border-border-default @container overflow-hidden rounded-md border py-2 ${containerClassName}`}
        style={{ width }}
      >
        <MessageBox inGame isInGameChannel pos={1} timestamp={t1}>
          {getChildren({ timestamp: t1 })}
        </MessageBox>
        <MessageBox
          inGame
          isInGameChannel
          pos={2}
          continued
          timestamp={t2}
          toolbar={
            <MessageToolbarBox timestamp={t2}>
              <MessageToolbarButton>
                <PersonRunning />
              </MessageToolbarButton>
              <MessageToolbarButton>
                <TowerBroadcast />
              </MessageToolbarButton>
            </MessageToolbarBox>
          }
        >
          {getChildren({
            shouldConcealNameOnLeft: true,
            timestamp: t2,
            body: <span>{continuedNote}</span>,
          })}
        </MessageBox>
        <MessageBox inGame isInGameChannel pos={3} timestamp={t3}>
          {getChildren({
            name: 'Archmage Bartholomew von Ravenscroft III (Disguised)',
            color: '#d97706',
            isMaster: true,
            icon: gmIcon,
            timestamp: t3,
            body: (
              <span>
                Long character name wraps at word boundaries while keeping timestamp aligned on the
                first line.
              </span>
            ),
          })}
        </MessageBox>
        <MessageBox inGame isInGameChannel pos={4} timestamp={t4}>
          {getChildren({
            name: '星野・爱丽丝・冯・克劳斯三世（发送失败测试）',
            color: '#dc2626',
            timestamp: t4,
            body: <span>Wider error indicator never collides with a long character name.</span>,
          })}
        </MessageBox>
      </div>
    </div>
  );
};

export const CompactLayout: Story = {
  render: () =>
    renderLayoutShowcase(
      'compact-layout',
      520,
      'Continued message with hover toolbar showing timestamp.',
    ),
};

export const NarrowIrcLayout: Story = {
  render: () =>
    renderLayoutShowcase(
      'irc-layout',
      375,
      'Continued message with hover toolbar showing timestamp.',
    ),
};

export const WideIrcLayout: Story = {
  render: () =>
    renderLayoutShowcase(
      'irc-layout',
      760,
      'Continued message in wide IRC keeps toolbar compact within the 5rem gutter.',
    ),
};

export const PingShowcase: Story = {
  render: () => (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 px-4">
      <div className="border-border-subtle flex flex-col divide-y rounded border">
        <MessageBox inGame isInGameChannel pos={1} timestamp={defaultTimestamp}>
          <MessagePingOverlay
            phase="strong"
            accentColor="#2563eb"
            durationMs={45_000}
            senders={[{ id: 'alice', name: 'Alice', emoji: '🎲', isMaster: true }]}
          />
          {getChildren({
            name: 'Elara',
            color: '#2563eb',
            body: (
              <span>
                Strong ping (~3s): gentle colored wash, inset ring, and sender badge at bottom-left.
              </span>
            ),
          })}
        </MessageBox>
        <MessageBox inGame isInGameChannel pos={2} timestamp={defaultTimestamp}>
          <MessagePingOverlay
            phase="linger"
            accentColor="#d97706"
            durationMs={45_000}
            senders={[
              { id: 'bob', name: 'Bob', emoji: '👀', isMaster: false },
              { id: 'carol', name: 'Carol', emoji: '⏳', isMaster: false },
            ]}
          />
          {getChildren({
            name: 'Garrick',
            color: '#d97706',
            body: (
              <span>
                Linger ping (~42s): badge bottom progress line drains down before fading out.
              </span>
            ),
          })}
        </MessageBox>
      </div>
    </div>
  ),
};

const renderIndentedShowcase = (containerClassName: string, width: number) => (
  <div className="px-6">
    <div
      className={`border-border-default @container overflow-hidden rounded-md border py-2 ${containerClassName}`}
      style={{ width }}
    >
      <MessageBox inGame isInGameChannel pos={1} indent={0} timestamp={defaultTimestamp}>
        {getChildren({
          name: 'Alice',
          color: '#2563eb',
          body: <span>We split up: I check the iron door while Brian watches the stairs.</span>,
        })}
      </MessageBox>
      <MessageBox
        inGame
        isInGameChannel
        pos={2}
        indent={1}
        prevIndent={0}
        nextIndent={1}
        timestamp={defaultTimestamp}
      >
        {getChildren({
          name: 'Keeper',
          color: '#334155',
          isMaster: true,
          icon: gmIcon,
          body: <span>A thin copper wire is stretched tightly across the lower doorframe.</span>,
        })}
      </MessageBox>
      <MessageBox
        inGame
        isInGameChannel
        pos={3}
        indent={2}
        prevIndent={1}
        nextIndent={2}
        timestamp={defaultTimestamp}
        toolbar={
          <MessageToolbarBox timestamp={defaultTimestamp}>
            <MessageToolbarButton>
              <IndentDecrease />
            </MessageToolbarButton>
            <MessageToolbarButton>
              <IndentIncrease />
            </MessageToolbarButton>
          </MessageToolbarBox>
        }
      >
        {getChildren({
          name: 'Alice',
          color: '#2563eb',
          body: <span>I pinch the wire steady and snip it with my pocket knife.</span>,
        })}
      </MessageBox>
      <MessageBox
        inGame
        isInGameChannel
        pos={4}
        indent={2}
        prevIndent={2}
        nextIndent={0}
        continued
        timestamp={defaultTimestamp}
      >
        {getChildren({
          shouldConcealNameOnLeft: true,
          body: <span>Then I nudge the door open a crack and peek inside.</span>,
        })}
      </MessageBox>
      <MessageBox inGame isInGameChannel pos={5} indent={0} timestamp={defaultTimestamp}>
        {getChildren({
          name: 'Brian',
          color: '#0f766e',
          body: <span>Back at the stairwell, I rack the shotgun and listen down below.</span>,
        })}
      </MessageBox>
    </div>
  </div>
);

export const IndentedWideIrc: Story = {
  render: () => renderIndentedShowcase('irc-layout', 760),
};

export const IndentedCompact: Story = {
  render: () => renderIndentedShowcase('compact-layout', 480),
};

export const IndentedPhone: Story = {
  render: () => renderIndentedShowcase('irc-layout', 360),
};

const DraftPreviewShowcase = ({
  containerClassName,
  width,
  initialLocked,
  showRuler,
}: {
  containerClassName: string;
  width: number;
  initialLocked: boolean;
  showRuler: boolean;
}) => {
  const [indent, setIndent] = useState(2);
  const [locked, setLocked] = useState(initialLocked);
  return (
    <div className="px-6">
      <div
        className={`border-border-default @container overflow-hidden rounded-md border py-2 ${containerClassName}`}
        style={{ width }}
      >
        <MessageBox
          inGame
          isInGameChannel
          pos={1}
          indent={0}
          prevIndent={null}
          nextIndent={1}
          timestamp={defaultTimestamp}
        >
          {getChildren({
            name: 'Alice',
            color: '#2563eb',
            body: <span>We split up: I check the iron door while Brian watches the stairs.</span>,
          })}
        </MessageBox>
        <MessageBox
          inGame
          isInGameChannel
          pos={2}
          indent={1}
          prevIndent={0}
          nextIndent={2}
          timestamp={defaultTimestamp}
        >
          {getChildren({
            name: 'Keeper',
            color: '#334155',
            isMaster: true,
            icon: gmIcon,
            body: <span>A thin copper wire is stretched tightly across the lower doorframe.</span>,
          })}
        </MessageBox>
        <MessageBox
          inGame
          isInGameChannel
          pos={3}
          indent={2}
          prevIndent={1}
          nextIndent={indent}
          timestamp={defaultTimestamp}
        >
          {getChildren({
            name: 'Alice',
            color: '#2563eb',
            body: (
              <span>
                I pinch the wire steady and snip it quickly — 轻轻夹紧铜丝并剪断（gypqj 测试）。
              </span>
            ),
          })}
        </MessageBox>
        <PreviewBox
          id="preview-draft"
          pos={4}
          isLast
          isSelf
          inGame
          isInGameChannel
          className="pt-4"
          indent={indent}
          prevIndent={2}
          nextIndent={null}
        >
          <MessageIndentRuler
            indent={indent}
            locked={locked}
            onSelect={(level) => {
              setIndent(level);
              setLocked(true);
            }}
            onUnlock={() => {
              setIndent(2);
              setLocked(false);
            }}
            className={
              locked || showRuler
                ? 'left-message-indent-ruler pointer-events-auto absolute -top-1.5 z-20 opacity-100'
                : 'left-message-indent-ruler pointer-events-none absolute -top-1.5 z-20 opacity-0 group-hover/item:pointer-events-auto group-hover/item:opacity-100'
            }
          />
          <div className="irc:flex-col irc:items-end irc:justify-start flex items-center justify-between gap-x-4 gap-y-1 pb-2">
            <div className="irc:shrink-0 irc:text-right relative max-w-full shrink grow rounded-sm">
              <NameBox color="#334155" isMaster icon={gmIcon} interactive>
                Keeper
              </NameBox>
              <NameColon />
            </div>
          </div>
          <div className="irc:pl-message-indent">
            <div className="pr-message-compact irc:pr-message pb-1">
              The wire slackens with a faint metallic ping, and the latch clicks open.
            </div>
            <div className="pr-message-compact irc:pr-message font-ui relative flex w-full flex-wrap justify-start gap-1 pt-1 text-sm">
              <ButtonInline>
                <Icon icon={PersonRunning} className="opacity-50" />
                Action
              </ButtonInline>
              <ButtonInline>
                <Icon icon={Whisper} className="opacity-50" />
                Whisper
              </ButtonInline>
              <ButtonInline>
                <Icon icon={TowerBroadcast} className="opacity-50" />
                Mute
              </ButtonInline>
              <div className="ml-auto flex gap-1">
                <ButtonInline variant="primary">
                  <Icon icon={PaperPlane} />
                  Send
                </ButtonInline>
              </div>
            </div>
          </div>
        </PreviewBox>
      </div>
    </div>
  );
};

const DragRulerShowcase = () => {
  const pointerDotRef = useRef<HTMLDivElement | null>(null);
  return (
    <div className="px-6">
      <div
        className="border-border-default irc-layout @container overflow-hidden rounded-md border py-2"
        style={{ width: 760 }}
      >
        <MessageBox
          inGame
          isInGameChannel
          pos={1}
          indent={0}
          prevIndent={null}
          nextIndent={1}
          timestamp={defaultTimestamp}
        >
          {getChildren({
            name: 'Alice',
            color: '#2563eb',
            body: <span>We split up: I check the iron door while Brian watches the stairs.</span>,
          })}
        </MessageBox>
        <div className="relative">
          <MessageBox
            inGame
            isInGameChannel
            lifting
            pos={2}
            indent={2}
            timestamp={defaultTimestamp}
          >
            {getChildren({
              name: 'Keeper',
              color: '#334155',
              isMaster: true,
              icon: gmIcon,
              body: (
                <span>A thin copper wire is stretched tightly across the lower doorframe.</span>
              ),
            })}
          </MessageBox>
          <MessageIndentDragRuler
            indent={2}
            baseIndent={2}
            pointerDotRef={pointerDotRef}
            className="left-message-indent-ruler absolute -top-2.5"
          />
        </div>
      </div>
    </div>
  );
};

export const IndentedDraftPreviewIrcLocked: Story = {
  render: () => (
    <DraftPreviewShowcase
      containerClassName="irc-layout"
      width={760}
      initialLocked={true}
      showRuler
    />
  ),
};

export const IndentedDraftPreviewIrcAutoHover: Story = {
  render: () => (
    <DraftPreviewShowcase
      containerClassName="irc-layout"
      width={760}
      initialLocked={false}
      showRuler
    />
  ),
};

export const IndentedDraftPreviewIrcAuto: Story = {
  render: () => (
    <DraftPreviewShowcase
      containerClassName="irc-layout"
      width={760}
      initialLocked={false}
      showRuler={false}
    />
  ),
};

export const IndentedDraftPreviewPhoneLocked: Story = {
  render: () => (
    <DraftPreviewShowcase
      containerClassName="irc-layout"
      width={360}
      initialLocked={true}
      showRuler
    />
  ),
};

export const IndentedDragRuler: Story = {
  render: () => <DragRulerShowcase />,
};
