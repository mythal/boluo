import type { ComponentChangePreview, ComponentSnapshot } from '@boluo/api';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { EntityComponentReport } from '@boluo/ui/entities/EntityComponentReport';
import { ContentGuard } from '@boluo/ui/chat/ContentGuard';
import { MessageBox } from '@boluo/ui/chat/MessageBox';
import { PreviewBox } from '@boluo/ui/chat/PreviewBox';

const makeSnapshot = (
  key: string,
  displayName: string,
  value: number,
  max?: number,
): ComponentSnapshot => ({
  component: {
    entryId: `entry-${key}`,
    scopeId: 'scope',
    key,
    componentType: 'core/counter',
  },
  displayName,
  payload: {
    payloadType: 'JSON',
    schemaVersion: 1,
    data: max == null ? { value } : { value, max },
  },
});

const manySnapshotItems: ComponentSnapshot[] = [
  makeSnapshot('hp', '血量', 9, 12),
  makeSnapshot('mp', '魔法值', 10, 14),
  makeSnapshot('san', '理智', 52, 99),
  makeSnapshot('luck', '幸运', 65),
  makeSnapshot('str', '力量', 60),
  makeSnapshot('con', '体质', 55),
  makeSnapshot('siz', '体型', 65),
  makeSnapshot('dex', '敏捷', 70),
  makeSnapshot('app', '外貌', 50),
  makeSnapshot('int', '智力', 75),
  makeSnapshot('pow', '意志', 70),
  makeSnapshot('edu', '教育', 80),
  makeSnapshot('spot_hidden', '侦查', 70),
  makeSnapshot('listen', '聆听', 60),
  makeSnapshot('library_use', '图书馆使用', 75),
  makeSnapshot('psychology', '心理学', 50),
  makeSnapshot('fast_talk', '话术', 55),
  makeSnapshot('persuade', '说服', 45),
  makeSnapshot('charm', '魅惑', 30),
  makeSnapshot('intimidate', '恐吓', 25),
  makeSnapshot('dodge', '闪避', 35),
  makeSnapshot('brawl', '斗殴', 40),
  makeSnapshot('firearms', '射击', 50),
  makeSnapshot('stealth', '潜行', 45),
  makeSnapshot('sleight_of_hand', '妙手', 20),
  makeSnapshot('locksmith', '撬锁', 30),
  makeSnapshot('first_aid', '急救', 50),
  makeSnapshot('medicine', '医学', 35),
  makeSnapshot('psychoanalysis', '精神分析', 20),
  makeSnapshot('occult', '神秘学', 40),
  makeSnapshot('history', '历史', 45),
  makeSnapshot('credit_rating', '信用评级', 40),
];

const manyChangeItems: ComponentChangePreview[] = [
  {
    component: { entryId: 'entry-hp', scopeId: 'scope', key: 'hp', componentType: 'core/counter' },
    displayName: '血量',
    before: { payloadType: 'JSON', schemaVersion: 1, data: { value: 12, max: 12 } },
    after: { payloadType: 'JSON', schemaVersion: 1, data: { value: 9, max: 12 } },
  },
  {
    component: { entryId: 'entry-mp', scopeId: 'scope', key: 'mp', componentType: 'core/counter' },
    displayName: '魔法值',
    before: { payloadType: 'JSON', schemaVersion: 1, data: { value: 14, max: 14 } },
    after: { payloadType: 'JSON', schemaVersion: 1, data: { value: 10, max: 14 } },
  },
  {
    component: {
      entryId: 'entry-san',
      scopeId: 'scope',
      key: 'san',
      componentType: 'core/counter',
    },
    displayName: '理智',
    before: { payloadType: 'JSON', schemaVersion: 1, data: { value: 60, max: 99 } },
    after: { payloadType: 'JSON', schemaVersion: 1, data: { value: 52, max: 99 } },
  },
  {
    component: {
      entryId: 'entry-luck',
      scopeId: 'scope',
      key: 'luck',
      componentType: 'core/counter',
    },
    displayName: '幸运',
    before: { payloadType: 'JSON', schemaVersion: 1, data: { value: 55 } },
    after: { payloadType: 'JSON', schemaVersion: 1, data: { value: 65 } },
  },
  ...manySnapshotItems.slice(4, 23).map((item): ComponentChangePreview => ({
    component: item.component,
    displayName: item.displayName,
    before: null,
    after: item.payload,
  })),
  {
    component: {
      entryId: 'entry-temp',
      scopeId: 'scope',
      key: 'temp_buff',
      componentType: 'core/counter',
    },
    displayName: '临时增益',
    before: { payloadType: 'JSON', schemaVersion: 1, data: { value: 2 } },
    after: null,
  },
];

const snapshotItems: ComponentSnapshot[] = [
  {
    component: {
      entryId: 'hp',
      scopeId: 'scope',
      key: 'hp',
      componentType: 'core/counter',
    },
    displayName: '血量',
    payload: { payloadType: 'JSON', schemaVersion: 1, data: { value: 9, max: 20 } },
  },
  {
    component: {
      entryId: 'strength',
      scopeId: 'scope',
      key: '力量',
      componentType: 'core/counter',
    },
    displayName: '力量',
    payload: { payloadType: 'JSON', schemaVersion: 1, data: { value: 60 } },
  },
  {
    component: {
      entryId: 'mp',
      scopeId: 'scope',
      key: 'mp',
      componentType: 'core/counter',
    },
    displayName: '魔法值',
    payload: { payloadType: 'JSON', schemaVersion: 1, data: { value: 0, max: 10 } },
  },
];

const meta = {
  title: 'Entities/Component Report',
  component: EntityComponentReport,
  tags: ['autodocs'],
  args: {
    source: '.st show',
    scopeNames: { scope: '暁美ほむら' },
    entity: {
      start: 0,
      len: 8,
      report: {
        type: 'Snapshot',
        items: snapshotItems,
      },
    },
  },
} satisfies Meta<typeof EntityComponentReport>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Snapshot: Story = {};
export const MessageBackgrounds: Story = {
  render: (args) => (
    <div className="w-[min(32rem,calc(100vw-2rem))] space-y-4">
      {[true, false].map((inGame) => (
        <div key={String(inGame)}>
          <div className="text-text-muted mb-1 text-sm">{inGame ? 'In game' : 'Out of game'}</div>
          <MessageBox inGame={inGame} isInGameChannel>
            <div className="col-start-2">
              <EntityComponentReport {...args} />
            </div>
          </MessageBox>
          <PreviewBox
            id={`counters-${inGame}`}
            pos={1}
            inGame={inGame}
            isInGameChannel
            isLast
            isSelf
          >
            <div className="col-start-2">
              <EntityComponentReport {...args} preview />
            </div>
          </PreviewBox>
        </div>
      ))}
    </div>
  ),
};
export const Empty: Story = {
  args: { entity: { start: 0, len: 8, report: { type: 'Snapshot', items: [] } } },
};
export const Changed: Story = {
  args: {
    entity: {
      start: 0,
      len: 8,
      report: {
        type: 'Change',
        items: [{ entryId: 'hp', scopeId: 'scope', key: 'hp', componentType: 'core/counter' }],
      },
    },
    changes: [
      {
        component: { entryId: 'hp', scopeId: 'scope', key: 'hp', componentType: 'core/counter' },
        displayName: '血量',
        before: { payloadType: 'JSON', schemaVersion: 1, data: { value: 12, max: 20 } },
        after: { payloadType: 'JSON', schemaVersion: 1, data: { value: 9, max: 20 } },
      },
    ],
  },
};
export const ValueAndMaxChanged: Story = {
  args: {
    ...Changed.args,
    changes: [
      {
        component: { entryId: 'hp', scopeId: 'scope', key: 'hp', componentType: 'core/counter' },
        displayName: '血量',
        before: { payloadType: 'JSON', schemaVersion: 1, data: { value: 12, max: 14 } },
        after: { payloadType: 'JSON', schemaVersion: 1, data: { value: 9, max: 20 } },
      },
    ],
  },
};
export const Unchanged: Story = {
  args: {
    ...Changed.args,
    changes: [
      {
        component: { entryId: 'hp', scopeId: 'scope', key: 'hp', componentType: 'core/counter' },
        displayName: '血量',
        before: { payloadType: 'JSON', schemaVersion: 1, data: { value: 12, max: 20 } },
        after: { payloadType: 'JSON', schemaVersion: 1, data: { value: 12, max: 20 } },
      },
    ],
  },
};
export const Preview: Story = {
  args: {
    entity: {
      start: 0,
      len: 8,
      report: {
        type: 'ChangePreview',
        items: [
          {
            component: {
              entryId: 'hp',
              scopeId: 'scope',
              key: 'hp',
              componentType: 'core/counter',
            },
            displayName: '血量',
            before: { payloadType: 'JSON', schemaVersion: 1, data: { value: 12, max: 20 } },
            after: { payloadType: 'JSON', schemaVersion: 1, data: { value: 9, max: 20 } },
          },
        ],
      },
    },
  },
};
export const Created: Story = {
  args: {
    ...Changed.args,
    changes: [
      {
        component: { entryId: 'hp', scopeId: 'scope', key: 'hp', componentType: 'core/counter' },
        displayName: '血量',
        before: null,
        after: { payloadType: 'JSON', schemaVersion: 1, data: { value: 12, max: 20 } },
      },
    ],
  },
};
export const Deleted: Story = {
  args: {
    ...Changed.args,
    changes: [
      {
        component: { entryId: 'hp', scopeId: 'scope', key: 'hp', componentType: 'core/counter' },
        displayName: '血量',
        before: { payloadType: 'JSON', schemaVersion: 1, data: { value: 12, max: 20 } },
        after: null,
      },
    ],
  },
};
export const Unconfirmed: Story = { args: { ...Changed.args, changes: undefined } };
export const Loading: Story = { args: { ...Unconfirmed.args, loadState: 'loading' } };
export const NoPermission: Story = {
  args: { ...Unconfirmed.args, loadState: 'no-permission' },
};
export const LoadFailed: Story = { args: { ...Unconfirmed.args, loadState: 'error' } };
export const Narrow: Story = {
  decorators: [
    (Story) => (
      <div className="w-40">
        <Story />
      </div>
    ),
  ],
};

export const UnsupportedComponent: Story = {
  args: {
    entity: {
      start: 0,
      len: 0,
      report: {
        type: 'Snapshot',
        items: [
          {
            component: {
              scopeId: 'scope',
              entryId: 'text',
              key: 'description',
              componentType: 'example/text',
            },
            displayName: 'Description',
            payload: { payloadType: 'JSON', schemaVersion: 1, data: { text: 'Hello' } },
          },
          {
            component: {
              scopeId: 'scope',
              entryId: 'notes',
              key: 'notes',
              componentType: 'example/text',
            },
            displayName: '',
            payload: { payloadType: 'JSON', schemaVersion: 1, data: { text: 'Notes' } },
          },
        ],
      },
    },
  },
};

export const UnknownScope: Story = { args: { scopeNames: {} } };

export const MultipleScopes: Story = {
  args: {
    scopeNames: { scope: '暁美ほむら', 'another-scope': '鹿目まどか' },
    entity: {
      ...meta.args.entity,
      report: {
        type: 'Snapshot',
        items: [
          ...snapshotItems,
          {
            component: {
              entryId: 'another-hp',
              scopeId: 'another-scope',
              key: 'hp',
              componentType: 'core/counter',
            },
            displayName: '血量',
            payload: { payloadType: 'JSON', schemaVersion: 1, data: { value: 15 } },
          },
        ],
      },
    },
  },
};

export const MediumSnapshot: Story = {
  args: {
    entity: {
      start: 0,
      len: 8,
      report: {
        type: 'Snapshot',
        items: manySnapshotItems.slice(0, 10),
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="w-[min(48rem,calc(100vw-2rem))]">
        <Story />
      </div>
    ),
  ],
};

export const ManySnapshot: Story = {
  args: {
    entity: {
      start: 0,
      len: 8,
      report: {
        type: 'Snapshot',
        items: manySnapshotItems,
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="w-[min(48rem,calc(100vw-2rem))]">
        <Story />
      </div>
    ),
  ],
};

export const ManyChanges: Story = {
  args: {
    source: '.st hp-3 mp-4 san-8 luck+10 力量60体质55...',
    entity: {
      start: 0,
      len: 42,
      report: {
        type: 'Change',
        items: manyChangeItems.map((item) => item.component),
      },
    },
    changes: manyChangeItems,
  },
  decorators: [
    (Story) => (
      <div className="w-[min(48rem,calc(100vw-2rem))]">
        <Story />
      </div>
    ),
  ],
};

export const ManyPreview: Story = {
  args: {
    source: '.st hp-3 mp-4 san-8 luck+10 力量60体质55...',
    preview: true,
    entity: {
      start: 0,
      len: 42,
      report: {
        type: 'ChangePreview',
        items: manyChangeItems,
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="w-[min(48rem,calc(100vw-2rem))]">
        <Story />
      </div>
    ),
  ],
};

export const ManyInMessage: Story = {
  render: (args) => (
    <div className="w-[min(48rem,calc(100vw-2rem))] space-y-4">
      <div>
        <div className="text-text-muted mb-1 text-sm">Small update (3 items — single column)</div>
        <MessageBox inGame isInGameChannel>
          <div className="col-start-2">
            <EntityComponentReport {...args} />
          </div>
        </MessageBox>
      </div>
      <div>
        <div className="text-text-muted mb-1 text-sm">
          Full sheet snapshot (32 items — compact grid + collapsed)
        </div>
        <MessageBox inGame isInGameChannel>
          <div className="col-start-2">
            <EntityComponentReport
              {...args}
              entity={{
                start: 0,
                len: 8,
                report: { type: 'Snapshot', items: manySnapshotItems },
              }}
            />
          </div>
        </MessageBox>
      </div>
      <div>
        <div className="text-text-muted mb-1 text-sm">
          Live bulk preview (24 items — tighter preview limit)
        </div>
        <PreviewBox id="many-preview" pos={1} inGame={false} isInGameChannel isLast isSelf>
          <div className="col-start-2">
            <EntityComponentReport
              {...args}
              preview
              entity={{
                start: 0,
                len: 42,
                report: { type: 'ChangePreview', items: manyChangeItems },
              }}
            />
          </div>
        </PreviewBox>
      </div>
    </div>
  ),
};

export const ManyNarrow: Story = {
  args: ManySnapshot.args,
  decorators: [
    (Story) => (
      <div className="w-72">
        <Story />
      </div>
    ),
  ],
};

export const InScrollableChat: Story = {
  render: (args) => (
    <div className="border-border-default bg-surface-canvas h-[28rem] w-[min(48rem,calc(100vw-2rem))] overflow-y-auto rounded border p-2">
      <MessageBox inGame isInGameChannel>
        <div className="col-start-2 text-sm">打开日记本后，你看到一页密密麻麻的角色数据记录。</div>
      </MessageBox>
      <MessageBox inGame isInGameChannel>
        <div className="col-start-2">
          <EntityComponentReport
            {...args}
            entity={{
              start: 0,
              len: 8,
              report: { type: 'Snapshot', items: manySnapshotItems },
            }}
          />
        </div>
      </MessageBox>
      <MessageBox inGame isInGameChannel>
        <div className="col-start-2 text-sm">
          「让我确认一下侦查和图书馆使用……好的，我们继续往前走吧。」
        </div>
      </MessageBox>
      <MessageBox inGame={false} isInGameChannel>
        <div className="col-start-2 text-sm">（这里模拟聊天流靠近底部的最新一条批量更新）</div>
      </MessageBox>
      <MessageBox inGame isInGameChannel>
        <div className="col-start-2">
          <EntityComponentReport
            {...args}
            source=".st hp-3 mp-4 san-8 luck+10 力量60体质55..."
            entity={{
              start: 0,
              len: 42,
              report: {
                type: 'Change',
                items: manyChangeItems.map((item) => item.component),
              },
            }}
            changes={manyChangeItems}
          />
        </div>
      </MessageBox>
    </div>
  ),
};

const edgeCaseChanges: ComponentChangePreview[] = [
  {
    component: {
      entryId: 'entry-big',
      scopeId: 'scope',
      key: 'shield',
      componentType: 'core/counter',
    },
    displayName: '护盾值',
    before: { payloadType: 'JSON', schemaVersion: 1, data: { value: 12, max: 12 } },
    after: { payloadType: 'JSON', schemaVersion: 1, data: { value: 900, max: 1200 } },
  },
  {
    component: {
      entryId: 'entry-huge-delta',
      scopeId: 'scope',
      key: 'score',
      componentType: 'core/counter',
    },
    displayName: '积分',
    before: { payloadType: 'JSON', schemaVersion: 1, data: { value: 0 } },
    after: { payloadType: 'JSON', schemaVersion: 1, data: { value: 123456789 } },
  },
  {
    component: {
      entryId: 'entry-pistol-ammo',
      scopeId: 'scope',
      key: 'pistol_ammo',
      componentType: 'core/counter',
    },
    displayName: '弹药',
    before: { payloadType: 'JSON', schemaVersion: 1, data: { value: 12, max: 12 } },
    after: { payloadType: 'JSON', schemaVersion: 1, data: { value: 9, max: 12 } },
  },
  {
    component: {
      entryId: 'entry-rifle-ammo',
      scopeId: 'scope',
      key: 'rifle_ammo',
      componentType: 'core/counter',
    },
    displayName: '弹药',
    before: { payloadType: 'JSON', schemaVersion: 1, data: { value: 5, max: 5 } },
    after: { payloadType: 'JSON', schemaVersion: 1, data: { value: 4, max: 5 } },
  },
  {
    component: {
      entryId: 'entry-long-name',
      scopeId: 'scope',
      key: 'mythos_check_bonus',
      componentType: 'core/counter',
    },
    displayName: '克苏鲁神话知识检定修正',
    before: { payloadType: 'JSON', schemaVersion: 1, data: { value: 10 } },
    after: { payloadType: 'JSON', schemaVersion: 1, data: { value: 25 } },
  },
  ...manyChangeItems.slice(2, 10),
];

export const ManyEdgeCases: Story = {
  args: {
    source: '.st shield:900 score:123456789 pistol_ammo-3 rifle_ammo-1 ...',
    entity: {
      start: 0,
      len: 58,
      report: {
        type: 'Change',
        items: [
          ...edgeCaseChanges.map((item) => item.component),
          {
            entryId: 'entry-missing',
            scopeId: 'scope',
            key: 'pending_counter',
            componentType: 'core/counter',
          },
        ],
      },
    },
    changes: edgeCaseChanges,
  },
  decorators: [
    (Story) => (
      <div className="w-[min(48rem,calc(100vw-2rem))]">
        <Story />
      </div>
    ),
  ],
};

export const ManyWhisperGuarded: Story = {
  render: (args) => (
    <div className="w-[min(48rem,calc(100vw-2rem))]">
      <MessageBox inGame isInGameChannel>
        <div className="col-start-2">
          <ContentGuard active>
            <EntityComponentReport
              {...args}
              entity={{
                start: 0,
                len: 8,
                report: { type: 'Snapshot', items: manySnapshotItems },
              }}
            />
          </ContentGuard>
        </div>
      </MessageBox>
    </div>
  ),
};
