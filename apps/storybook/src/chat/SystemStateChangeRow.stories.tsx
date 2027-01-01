import MoveVertical from '@boluo/icons/MoveVertical';
import { MessageBox } from '@boluo/ui/chat/MessageBox';
import { MessageContentBox } from '@boluo/ui/chat/MessageContentBox';
import { MessageHandleBox } from '@boluo/ui/chat/MessageHandleBox';
import { MessageNamePlate } from '@boluo/ui/chat/MessageNamePlate';
import { MessageTimeDisplay } from '@boluo/ui/chat/MessageTimeDisplay';
import { NameBox } from '@boluo/ui/chat/NameBox';
import { SystemStateChangeRow } from '@boluo/ui/chat/SystemStateChangeRow';
import { CounterArrowValue, EntityComponentReport } from '@boluo/ui/entities/EntityComponentReport';
import type { Meta, StoryObj } from '@storybook/react-vite';

const timestamp = <MessageTimeDisplay createdAt={new Date('2026-12-24T12:18:00Z')} />;

const meta: Meta<typeof SystemStateChangeRow> = {
  title: 'Chat/SystemStateChangeRow',
  component: SystemStateChangeRow,
};

export default meta;
type Story = StoryObj<typeof SystemStateChangeRow>;

export const InChatStream: Story = {
  render: () => (
    <div className="bg-pane-bg border-border-pane @container w-[min(48rem,calc(100vw-2rem))] overflow-hidden rounded-sm border">
      <MessageBox inGame isInGameChannel timestamp={timestamp}>
        <MessageHandleBox>
          <MoveVertical className="inline text-xs" />
        </MessageHandleBox>
        <MessageNamePlate timestamp={timestamp}>
          <NameBox color="#2b6cb0" inGame interactive>
            Lin
          </NameBox>
        </MessageNamePlate>
        <MessageContentBox>I duck under the crossbow bolt, catching a graze.</MessageContentBox>
      </MessageBox>

      <SystemStateChangeRow
        timestamp={timestamp}
        handle={
          <MessageHandleBox>
            <MoveVertical className="inline text-xs" />
          </MessageHandleBox>
        }
        characterNode={
          <NameBox layout="inline" color="#2b6cb0" inGame interactive>
            Lin
          </NameBox>
        }
      >
        <span className="inline-flex items-baseline gap-1.5">
          <span className="text-text-secondary font-medium">HP</span>
          <CounterArrowValue before={{ value: 53, max: 53 }} after={{ value: 38, max: 53 }} />
        </span>
      </SystemStateChangeRow>

      <SystemStateChangeRow
        timestamp={timestamp}
        handle={
          <MessageHandleBox>
            <MoveVertical className="inline text-xs" />
          </MessageHandleBox>
        }
        characterNode={
          <NameBox layout="inline" color="#2b6cb0" inGame interactive>
            Lin
          </NameBox>
        }
      >
        <span className="inline-flex items-baseline gap-1.5">
          <span className="text-text-secondary font-medium">EXP</span>
          <CounterArrowValue before={{ value: 120 }} after={{ value: 140 }} />
        </span>
        <span className="text-text-muted" aria-hidden="true">
          ·
        </span>
        <span className="inline-flex items-baseline gap-1.5">
          <span className="text-text-secondary font-medium">Fate</span>
          <CounterArrowValue before={{ value: 1, max: 3 }} after={{ value: 0, max: 3 }} />
        </span>
      </SystemStateChangeRow>

      <SystemStateChangeRow
        timestamp={timestamp}
        handle={
          <MessageHandleBox>
            <MoveVertical className="inline text-xs" />
          </MessageHandleBox>
        }
        characterNode={
          <NameBox layout="inline" color="#2b6cb0" inGame interactive>
            Lin
          </NameBox>
        }
      >
        <div className="w-full">
          <EntityComponentReport
            source=".st str:60 dex:70 pow:65 spot:75 listen:60 edu:80"
            entity={{
              start: 0,
              len: 44,
              report: {
                type: 'Change',
                items: [
                  { entryId: 'str', scopeId: 's', key: 'str', componentType: 'core/counter' },
                  { entryId: 'dex', scopeId: 's', key: 'dex', componentType: 'core/counter' },
                  { entryId: 'pow', scopeId: 's', key: 'pow', componentType: 'core/counter' },
                  { entryId: 'spot', scopeId: 's', key: 'spot', componentType: 'core/counter' },
                  { entryId: 'listen', scopeId: 's', key: 'listen', componentType: 'core/counter' },
                  { entryId: 'edu', scopeId: 's', key: 'edu', componentType: 'core/counter' },
                ],
              },
            }}
            changes={[
              {
                component: {
                  entryId: 'str',
                  scopeId: 's',
                  key: 'str',
                  componentType: 'core/counter',
                },
                displayName: 'STR',
                before: { payloadType: 'JSON', schemaVersion: 1, data: { value: 50 } },
                after: { payloadType: 'JSON', schemaVersion: 1, data: { value: 60 } },
              },
              {
                component: {
                  entryId: 'dex',
                  scopeId: 's',
                  key: 'dex',
                  componentType: 'core/counter',
                },
                displayName: 'DEX',
                before: { payloadType: 'JSON', schemaVersion: 1, data: { value: 65 } },
                after: { payloadType: 'JSON', schemaVersion: 1, data: { value: 70 } },
              },
              {
                component: {
                  entryId: 'pow',
                  scopeId: 's',
                  key: 'pow',
                  componentType: 'core/counter',
                },
                displayName: 'POW',
                before: { payloadType: 'JSON', schemaVersion: 1, data: { value: 60 } },
                after: { payloadType: 'JSON', schemaVersion: 1, data: { value: 65 } },
              },
              {
                component: {
                  entryId: 'spot',
                  scopeId: 's',
                  key: 'spot',
                  componentType: 'core/counter',
                },
                displayName: 'Spot',
                before: { payloadType: 'JSON', schemaVersion: 1, data: { value: 70 } },
                after: { payloadType: 'JSON', schemaVersion: 1, data: { value: 75 } },
              },
              {
                component: {
                  entryId: 'listen',
                  scopeId: 's',
                  key: 'listen',
                  componentType: 'core/counter',
                },
                displayName: 'Listen',
                before: { payloadType: 'JSON', schemaVersion: 1, data: { value: 55 } },
                after: { payloadType: 'JSON', schemaVersion: 1, data: { value: 60 } },
              },
              {
                component: {
                  entryId: 'edu',
                  scopeId: 's',
                  key: 'edu',
                  componentType: 'core/counter',
                },
                displayName: 'EDU',
                before: { payloadType: 'JSON', schemaVersion: 1, data: { value: 75 } },
                after: { payloadType: 'JSON', schemaVersion: 1, data: { value: 80 } },
              },
            ]}
          />
        </div>
      </SystemStateChangeRow>
    </div>
  ),
};

export const Archived: Story = {
  render: () => (
    <div className="bg-pane-bg border-border-pane @container w-[min(48rem,calc(100vw-2rem))] overflow-hidden rounded-sm border">
      <SystemStateChangeRow
        archived
        timestamp={timestamp}
        handle={
          <MessageHandleBox>
            <MoveVertical className="inline text-xs" />
          </MessageHandleBox>
        }
        characterNode={
          <NameBox layout="inline" color="#2b6cb0" inGame interactive>
            Lin
          </NameBox>
        }
      >
        <span className="inline-flex items-baseline gap-1.5">
          <span className="text-text-secondary font-medium">HP</span>
          <CounterArrowValue before={{ value: 53, max: 53 }} after={{ value: 38, max: 53 }} />
        </span>
      </SystemStateChangeRow>
    </div>
  ),
};

export const InIrcLayout: Story = {
  ...InChatStream,
  decorators: [
    (Story) => (
      <div className="irc-layout">
        <Story />
      </div>
    ),
  ],
};

export const IndentedInIrcLayout: Story = {
  render: () => (
    <div className="irc-layout bg-pane-bg border-border-pane @container w-[min(48rem,calc(100vw-2rem))] overflow-hidden rounded-sm border">
      <MessageBox
        inGame
        isInGameChannel
        indent={1}
        prevIndent={0}
        nextIndent={1}
        timestamp={timestamp}
      >
        <MessageHandleBox>
          <MoveVertical className="inline text-xs" />
        </MessageHandleBox>
        <MessageNamePlate timestamp={timestamp}>
          <NameBox color="#2b6cb0" inGame interactive>
            Lin
          </NameBox>
        </MessageNamePlate>
        <MessageContentBox>I duck under the crossbow bolt, catching a graze.</MessageContentBox>
      </MessageBox>
      <SystemStateChangeRow
        indent={1}
        prevIndent={1}
        nextIndent={0}
        timestamp={timestamp}
        handle={
          <MessageHandleBox>
            <MoveVertical className="inline text-xs" />
          </MessageHandleBox>
        }
        characterNode={
          <NameBox layout="inline" color="#2b6cb0" inGame isMaster interactive>
            Lin
          </NameBox>
        }
      >
        <span className="inline-flex items-baseline gap-1.5">
          <span className="text-text-secondary font-medium">HP</span>
          <CounterArrowValue before={{ value: 53, max: 53 }} after={{ value: 38, max: 53 }} />
        </span>
      </SystemStateChangeRow>
    </div>
  ),
};
