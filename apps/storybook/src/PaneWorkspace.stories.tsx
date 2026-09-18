import type { Meta, StoryObj } from '@storybook/react-vite';
import { PanePlayground } from './pane/PanePlayground';

const meta = {
  title: 'Panes/Workspace',
  component: PanePlayground,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A controlled workspace using @boluo/pane, local React state, and sample content. Drag any handle to move its pane. Drop over the upper or lower half of a pane to insert above or below it, or near a column edge to place it horizontally.',
      },
    },
  },
  args: { arrangement: 'columns', maxWidth: 1440 },
  argTypes: {
    arrangement: { control: 'radio', options: ['columns', 'stacked', 'empty'] },
    maxWidth: { control: { type: 'range', min: 390, max: 1920, step: 10 } },
  },
  render: (args) => <PanePlayground key={args.arrangement} {...args} />,
} satisfies Meta<typeof PanePlayground>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};
export const ThreeRows: Story = { args: { arrangement: 'stacked' } };
export const Empty: Story = { args: { arrangement: 'empty' } };
