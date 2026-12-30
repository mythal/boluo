import type { Meta, StoryObj } from '@storybook/react-vite';
import { EntityExprVariable } from '@boluo/ui/entities/EntityExprVariable';
import { IsTopLevelContext } from '@boluo/ui/entities/top-level';

const meta: Meta<typeof EntityExprVariable> = {
  title: 'Entities/Expr/Variable',
  component: EntityExprVariable,
  args: { node: { type: 'Variable', name: '力量', value: 60 } },
};

export default meta;
type Story = StoryObj<typeof EntityExprVariable>;

export const Alone: Story = {};

export const InFormula: Story = {
  decorators: [
    (Story) => (
      <IsTopLevelContext value={false}>
        <Story />
      </IsTopLevelContext>
    ),
  ],
};
