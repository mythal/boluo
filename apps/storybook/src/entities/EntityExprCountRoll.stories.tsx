import type { Meta, StoryObj } from '@storybook/react-vite';
import type { CountDie, EvaluatedExprOf, ExprOf } from '@boluo/api';
import { EntityExprCountRoll } from '@boluo/ui/entities/EntityExprCountRoll';

const atLeast7 = { op: '>=', value: { type: 'Num', value: 7 }, score: 1 } as const;

const pending = {
  type: 'CountRoll',
  counter: {
    type: 'Binary',
    op: '+',
    l: { type: 'Variable', name: '力量', value: 3 },
    r: { type: 'Variable', name: '敏捷', value: 2 },
  },
  face: 10,
  again: 10,
  rules: [atLeast7],
} satisfies ExprOf<'CountRoll'>;

const hit = (value: number): CountDie => ({ value, score: 1, marked: false });
const miss = (value: number): CountDie => ({ value, score: 0, marked: false });

const addedDice = {
  ...pending,
  counterValue: 5,
  ruleResults: [{ value: 7, count: 4 }],
  rounds: [
    [hit(10), miss(3), hit(8), miss(1), hit(10)],
    [hit(7), miss(4)],
  ],
  addedDiceLimited: false,
  value: 4,
} satisfies EvaluatedExprOf<'CountRoll'>;

const everySymbol = {
  type: 'CountRoll',
  name: '共鸣判定',
  counter: { type: 'Num', value: 5 },
  face: 10,
  again: 0,
  rules: [
    { op: '<=', value: { type: 'Num', value: 7 }, score: 1 },
    { op: '=', value: { type: 'Num', value: 1 }, score: 1 },
    { op: '=', value: { type: 'Num', value: 10 }, score: -1 },
    { op: '>=', value: { type: 'Num', value: 9 }, score: 0 },
  ],
  counterValue: 5,
  ruleResults: [
    { value: 7, count: 2 },
    { value: 1, count: 1 },
    { value: 10, count: 1 },
    { value: 9, count: 2 },
  ],
  rounds: [
    [
      { value: 1, score: 2, marked: false },
      hit(6),
      miss(8),
      { value: 9, score: 0, marked: true },
      { value: 10, score: -1, marked: true },
    ],
  ],
  addedDiceLimited: false,
  value: 2,
} satisfies EvaluatedExprOf<'CountRoll'>;

const die = (seed: number) => {
  const value = ((seed * 7) % 10) + 1;
  return value >= 7 ? hit(value) : miss(value);
};
const manyRounds = [64, 64, 64, 64].map((length, round) =>
  Array.from({ length }, (_, index) => die(index + round)),
);

const limited = {
  type: 'CountRoll',
  counter: { type: 'Num', value: 100 },
  face: 10,
  again: 2,
  rules: [atLeast7],
  counterValue: 100,
  ruleResults: [{ value: 7, count: manyRounds.flat().filter(({ score }) => score > 0).length }],
  rounds: manyRounds,
  addedDiceLimited: true,
  value: manyRounds.flat().reduce((sum, { score }) => sum + score, 0),
} satisfies EvaluatedExprOf<'CountRoll'>;

const meta: Meta<typeof EntityExprCountRoll> = {
  title: 'Entities/Expr/CountRoll',
  component: EntityExprCountRoll,
};

export default meta;
type Story = StoryObj<typeof EntityExprCountRoll>;

export const Pending: Story = { args: { node: pending } };

export const AddedDice: Story = { args: { node: addedDice } };

export const EverySymbol: Story = { args: { node: everySymbol } };

export const LimitedAtPhoneWidth: Story = {
  args: { node: limited },
  decorators: [
    (Story) => (
      <div className="w-80 wrap-break-word whitespace-pre-wrap">
        <Story />
      </div>
    ),
  ],
};
