import { Button } from '@boluo/ui/Button';
import { Tooltip } from '@boluo/ui/Tooltip';
import type { Meta, StoryObj } from '@storybook/react-vite';

const meta: Meta<typeof Tooltip> = {
  title: 'Base/Tooltip',
  component: Tooltip,
  parameters: { layout: 'centered' },
  args: { content: 'This is a tooltip', children: <Button>Hover me</Button> },
};

export default meta;
type Story = StoryObj<typeof Tooltip>;

export const Below: Story = {};

export const Above: Story = { args: { placement: 'top-start' } };
