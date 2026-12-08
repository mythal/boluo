import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import Mask from '@boluo/icons/Mask';
import { Disclosure } from '@boluo/ui/Disclosure';
import Icon from '@boluo/ui/Icon';
import { TextInput } from '@boluo/ui/TextInput';

const meta: Meta<typeof Disclosure> = {
  title: 'Base/Disclosure',
  component: Disclosure,
  decorators: [
    (Story) => (
      <div className="bg-surface-unit w-64 rounded-sm border p-3">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof Disclosure>;

const noop = () => {
  // do nothing
};

export const Collapsed: Story = {
  args: {
    label: 'Temporary name',
    open: false,
    onToggle: noop,
    children: <TextInput placeholder="e.g. Guard, Narrator" className="w-full" />,
  },
};

export const Expanded: Story = {
  args: {
    label: 'Temporary name',
    open: true,
    onToggle: noop,
    children: <TextInput placeholder="e.g. Guard, Narrator" className="w-full" />,
  },
};

export const WithIcon: Story = {
  args: {
    label: 'Temporary name',
    icon: <Icon icon={Mask} />,
    open: true,
    onToggle: noop,
    children: <TextInput placeholder="e.g. Guard, Narrator" className="w-full" />,
  },
};

const InteractiveDemo = () => {
  const [open, setOpen] = useState(false);
  return (
    <Disclosure
      label="Temporary name"
      icon={<Icon icon={Mask} />}
      open={open}
      onToggle={() => setOpen((value) => !value)}
    >
      <TextInput placeholder="e.g. Guard, Narrator" className="w-full" />
    </Disclosure>
  );
};

export const Interactive: Story = {
  render: () => <InteractiveDemo />,
};
