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
import type { ReactNode } from 'react';
import MoveVertical from '@boluo/icons/MoveVertical';
import PersonRunning from '@boluo/icons/PersonRunning';
import TowerBroadcast from '@boluo/icons/TowerBroadcast';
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
  icon?: ReactNode;
  inGameIndicator?: ReactNode;
  timestamp?: ReactNode;
  body?: ReactNode;
}

const getChildren = ({
  shouldConcealNameOnLeft = false,
  name = 'ほむら',
  color = '#3b82f6',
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
      <NameBox color={color} icon={icon} interactive>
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
