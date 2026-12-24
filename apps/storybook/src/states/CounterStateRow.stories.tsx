import { CircleIndicator } from '@boluo/ui/CircleIndicator';
import { CharacterStateGrid, CounterStateRow } from '@boluo/ui/states/CounterStateRow';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type FC } from 'react';

interface DemoItem {
  key: string;
  displayName: string;
  aliases: string[];
  value: number;
  min: number | null;
  max: number | null;
}

const INITIAL_ITEMS: DemoItem[] = [
  { key: 'hp', displayName: 'HP', aliases: ['health'], value: 38, min: 0, max: 53 },
  { key: 'mp', displayName: 'MP', aliases: ['mana'], value: 8, min: 0, max: 12 },
  { key: 'san', displayName: 'SAN', aliases: [], value: 62, min: 0, max: 99 },
  { key: 'luck', displayName: 'Luck', aliases: [], value: 55, min: 0, max: null },
  { key: 'shield', displayName: 'Shield', aliases: ['armor'], value: 8, min: 0, max: 6 },
  { key: 'fate', displayName: 'Fate', aliases: [], value: 0, min: 0, max: 3 },
  { key: 'debt', displayName: 'Karma', aliases: [], value: -2, min: 0, max: 3 },
  { key: 'str', displayName: 'STR', aliases: [], value: 60, min: null, max: null },
  { key: 'dex', displayName: 'DEX', aliases: [], value: 70, min: null, max: null },
  { key: 'pow', displayName: 'POW', aliases: [], value: 65, min: null, max: null },
  { key: 'spot', displayName: 'Spot', aliases: [], value: 75, min: null, max: null },
  { key: 'exp', displayName: 'EXP', aliases: [], value: 140, min: 0, max: null },
];

const GridDemo: FC<{ columns: 'auto' | 1; readOnly?: boolean }> = ({
  columns,
  readOnly = false,
}) => {
  const [items, setItems] = useState(INITIAL_ITEMS);
  const update = (key: string, nextValue: number) =>
    setItems((prev) =>
      prev.map((item) => (item.key === key ? { ...item, value: nextValue } : item)),
    );

  return (
    <div
      className={
        columns === 1
          ? 'bg-pane-bg border-border-pane @container w-72 space-y-2 rounded-sm border p-3'
          : 'bg-pane-bg border-border-pane @container w-[min(34rem,calc(100vw-2rem))] space-y-2 rounded-sm border p-3'
      }
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1">
          <span className="text-text-secondary text-xs font-bold">States</span>
          {readOnly ? (
            <span className="text-text-muted text-[11px] tabular-nums">({items.length})</span>
          ) : (
            <CircleIndicator
              countdown={{ durationMs: 12_000 }}
              className="text-brand-strong h-3.5 w-3.5 shrink-0"
            />
          )}
        </div>
      </div>
      <CharacterStateGrid columns={columns}>
        {items.map((item) => (
          <CounterStateRow
            key={item.key}
            entryKey={item.key}
            displayName={item.displayName}
            aliases={item.aliases}
            value={item.value}
            min={item.min}
            max={item.max}
            dirty={!readOnly && item.key === 'hp'}
            readOnly={readOnly}
            onEdit={readOnly ? undefined : () => {}}
            onChangeValue={(nextValue) => update(item.key, nextValue)}
          />
        ))}
      </CharacterStateGrid>
    </div>
  );
};

const meta: Meta<typeof CounterStateRow> = {
  title: 'States/CounterStateRow',
  component: CounterStateRow,
};

export default meta;
type Story = StoryObj<typeof CounterStateRow>;

export const DenseTwoColumnGrid: Story = {
  render: () => <GridDemo columns="auto" />,
};

export const SingleColumnReadOnly: Story = {
  render: () => <GridDemo columns={1} readOnly />,
};
