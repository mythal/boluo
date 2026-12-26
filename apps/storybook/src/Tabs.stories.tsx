import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import Dice from '@boluo/icons/Dice';
import HatGlasses from '@boluo/icons/HatGlasses';
import List from '@boluo/icons/List';
import MessageSquareText from '@boluo/icons/MessageSquareText';
import Mountain from '@boluo/icons/Mountain';
import Settings from '@boluo/icons/Settings';
import UserPlus from '@boluo/icons/UserPlus';
import { type TabItem, TabList, TabPanel, Tabs } from '@boluo/ui/Tabs';

const meta: Meta<typeof TabList> = {
  title: 'Base/Tabs',
  component: TabList,
};

export default meta;
type Story = StoryObj<typeof TabList>;

type HelpTab = 'DICE' | 'CHAT' | 'CHARACTERS';

const HELP_TABS: TabItem<HelpTab>[] = [
  { id: 'DICE', label: 'Dice', icon: <Dice /> },
  { id: 'CHAT', label: 'Chat', icon: <MessageSquareText /> },
  { id: 'CHARACTERS', label: 'Characters', icon: <HatGlasses /> },
];

const UnderlineHeaderDemo = () => {
  const [tab, setTab] = useState<HelpTab>('DICE');
  return (
    <Tabs value={tab} onChange={setTab}>
      <div className="bg-pane-bg border-border-pane w-96 max-w-full overflow-hidden rounded border">
        <div className="px-pane flex h-11 items-center text-sm font-medium">Help</div>
        <TabList items={HELP_TABS} inset="pane" aria-label="Help topics" />
        <TabPanel value="DICE">
          <div className="p-pane text-text-secondary text-sm">
            Roll with <code className="font-mono">.r 1d20+4</code> or{' '}
            <code className="font-mono">{'{4d6kh3}'}</code>.
          </div>
        </TabPanel>
        <TabPanel value="CHAT">
          <div className="p-pane text-text-secondary text-sm">
            Use <code className="font-mono">.mute</code> to pause live typing broadcast, or{' '}
            <code className="font-mono">.h</code> to whisper.
          </div>
        </TabPanel>
        <TabPanel value="CHARACTERS">
          <div className="p-pane text-text-secondary text-sm">
            Switch speaker for one message with <code className="font-mono">.as @Alice;</code> or
            update states with <code className="font-mono">.st hp-3</code>.
          </div>
        </TabPanel>
      </div>
    </Tabs>
  );
};

export const UnderlineHeader: Story = {
  render: () => <UnderlineHeaderDemo />,
};

const SegmentedDemo = () => {
  const [tab, setTab] = useState<'LIST' | 'INVITATION'>('LIST');
  const items: TabItem<'LIST' | 'INVITATION'>[] = [
    { id: 'LIST', label: 'List', icon: <List /> },
    { id: 'INVITATION', label: 'Invitation', icon: <UserPlus /> },
  ];
  return (
    <div className="bg-pane-bg border-border-pane w-80 max-w-full space-y-3 rounded border p-4">
      <TabList
        items={items}
        value={tab}
        onChange={setTab}
        variant="segmented"
        aria-label="Member view"
      />
      <p className="text-text-secondary text-sm">Active tab: {tab}</p>
    </div>
  );
};

export const Segmented: Story = {
  render: () => <SegmentedDemo />,
};

const OverflowDemo = () => {
  const [tab, setTab] = useState('DICE');
  const items: TabItem[] = [
    { id: 'DICE', label: 'Dice', icon: <Dice /> },
    { id: 'CHAT', label: 'Chat & Whispers', icon: <MessageSquareText /> },
    { id: 'CHARACTERS', label: 'Characters', icon: <HatGlasses /> },
    { id: 'MAPS', label: 'Grid Maps', icon: <Mountain /> },
    { id: 'SETTINGS', label: 'Settings', icon: <Settings /> },
    { id: 'DISABLED', label: 'Disabled', disabled: true },
  ];
  return (
    <div className="bg-pane-bg border-border-pane w-64 max-w-full overflow-hidden rounded border">
      <TabList items={items} value={tab} onChange={setTab} aria-label="Overflowing tabs" />
      <div className="text-text-secondary p-4 text-sm">
        Use ArrowLeft / ArrowRight / Home / End to navigate. Active: <strong>{tab}</strong>
      </div>
    </div>
  );
};

export const NarrowOverflow: Story = {
  render: () => <OverflowDemo />,
};
