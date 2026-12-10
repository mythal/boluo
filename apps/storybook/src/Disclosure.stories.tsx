import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import Archive from '@boluo/icons/Archive';
import Mask from '@boluo/icons/Mask';
import User from '@boluo/icons/User';
import Users from '@boluo/icons/Users';
import { Disclosure } from '@boluo/ui/Disclosure';
import Icon from '@boluo/ui/Icon';
import { TextInput } from '@boluo/ui/TextInput';

const compactDecorator: NonNullable<Meta<typeof Disclosure>['decorators']> = [
  (Story) => (
    <div className="bg-surface-unit w-64 rounded-sm border p-3">
      <Story />
    </div>
  ),
];

const meta: Meta<typeof Disclosure> = {
  title: 'Base/Disclosure',
  component: Disclosure,
};

export default meta;
type Story = StoryObj<typeof Disclosure>;

const noop = () => {
  // do nothing
};

export const Collapsed: Story = {
  decorators: compactDecorator,
  args: {
    label: 'Temporary name',
    open: false,
    onToggle: noop,
    children: <TextInput placeholder="e.g. Guard, Narrator" className="w-full" />,
  },
};

export const Expanded: Story = {
  decorators: compactDecorator,
  args: {
    label: 'Temporary name',
    open: true,
    onToggle: noop,
    children: <TextInput placeholder="e.g. Guard, Narrator" className="w-full" />,
  },
};

export const WithIcon: Story = {
  decorators: compactDecorator,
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
  decorators: compactDecorator,
  render: () => <InteractiveDemo />,
};

const SectionBoardDemo = () => {
  const [mineOpen, setMineOpen] = useState(true);
  const [othersOpen, setOthersOpen] = useState(true);
  const [archivedOpen, setArchivedOpen] = useState(false);

  return (
    <div className="bg-pane-bg grid w-[52rem] max-w-full grid-cols-1 items-start gap-x-6 gap-y-5 rounded-sm border p-4 md:grid-cols-3">
      <Disclosure
        variant="section"
        label="Mine"
        icon={<Icon icon={User} className="text-text-muted" />}
        open={mineOpen}
        onToggle={() => setMineOpen((value) => !value)}
      >
        <div className="bg-surface-default border-border-default rounded border p-2 text-sm">
          Alice
        </div>
        <div className="bg-surface-default border-border-default rounded border p-2 text-sm">
          Milo
        </div>
      </Disclosure>
      <Disclosure
        variant="section"
        label="Others"
        icon={<Icon icon={Users} className="text-text-muted" />}
        open={othersOpen}
        onToggle={() => setOthersOpen((value) => !value)}
      >
        <div className="bg-surface-default border-border-default rounded border p-2 text-sm">
          Bob
        </div>
      </Disclosure>
      <Disclosure
        variant="section"
        label="Archived"
        icon={<Icon icon={Archive} className="text-text-muted" />}
        open={archivedOpen}
        onToggle={() => setArchivedOpen((value) => !value)}
      >
        <div className="bg-surface-default border-border-default text-text-secondary rounded border p-2 text-sm">
          Old PC
        </div>
      </Disclosure>
    </div>
  );
};

export const SectionVariant: Story = {
  render: () => <SectionBoardDemo />,
};
