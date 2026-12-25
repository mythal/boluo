import type { Meta, StoryObj } from '@storybook/react-vite';
import type { EvaluatedExprOf } from '@boluo/api';
import type { ScriptDie, ScriptTone } from '@boluo/interpreter/script';
import { EntityExprNode } from '@boluo/ui/entities/EntityExprNode';
import { type ScriptState, ScriptOutcomesContext } from '@boluo/ui/entities/script-outcome';

const node = {
  type: 'ScriptRoll',
  name: 'V5',
  apiVersion: 1,
  scriptAssetId: 'asset',
  args: [
    { name: '骰数', type: 'number', value: { type: 'Num', value: 5 } },
    { name: '欲望', type: 'number', value: { type: 'Num', value: 2 } },
  ],
  states: [],
  seed: [1, 2, 3, 4],
  value: 4,
} satisfies EvaluatedExprOf<'ScriptRoll'>;

const die = (value: number, tone?: ScriptTone): ScriptDie => ({
  type: 'die',
  value,
  faces: 10,
  ...(tone ? { tone } : {}),
});

const done: ScriptState = {
  type: 'Done',
  value: 4,
  summary: [
    die(10, 'special'),
    die(7, 'positive'),
    die(3),
    { type: 'tag', text: '混乱大成功', tone: 'negative' },
  ],
  detail: [],
  changes: [],
};

const meta: Meta<{ state: ScriptState }> = {
  title: 'Entities/EntityExprScriptRoll',
  args: { state: done },
  render: ({ state }) => (
    <ScriptOutcomesContext value={{ read: () => state, retry: () => undefined }}>
      <EntityExprNode node={{ ...node, value: state.type === 'Done' ? state.value : NaN }} />
    </ScriptOutcomesContext>
  ),
};

export default meta;

type Story = StoryObj<typeof meta>;

export const Summary: Story = {};

const detailed: ScriptState = {
  ...done,
  detail: [
    { type: 'group', title: '第 1 轮', lines: [[die(10, 'positive'), die(2, 'muted')]] },
    { type: 'line', content: [{ type: 'text', text: '难度 3', muted: true }] },
    {
      type: 'table',
      rows: [
        [[{ type: 'text', text: '来源', bold: true }], [{ type: 'text', text: '数值' }]],
        [[{ type: 'text', text: '基础' }], [die(1, 'negative')]],
      ],
    },
  ],
};

export const Detail: Story = { args: { state: detailed } };

export const Pending: Story = { args: { state: { type: 'Pending' } } };

export const ScriptError: Story = {
  args: {
    state: {
      type: 'Failed',
      failure: { type: 'Error', message: 'TypeError: not a function', line: 3 },
    },
  },
};

export const Unavailable: Story = { args: { state: { type: 'Unavailable', reason: 'Script' } } };

export const PendingInsideArithmetic: Story = {
  args: { state: { type: 'Pending' } },
  render: ({ state }) => (
    <ScriptOutcomesContext value={{ read: () => state, retry: () => undefined }}>
      <EntityExprNode
        node={{
          type: 'Binary',
          op: '+',
          l: { ...node, value: NaN },
          r: { type: 'Num', value: 1 },
          value: NaN,
        }}
      />
    </ScriptOutcomesContext>
  ),
};

export const DetailInsideRepeat: Story = {
  args: { state: detailed },
  render: ({ state }) => (
    <ScriptOutcomesContext value={{ read: () => state, retry: () => undefined }}>
      <EntityExprNode
        node={{ type: 'Repeat', node, count: 2, evaluated: [node, node], value: 8 }}
      />
    </ScriptOutcomesContext>
  ),
};
