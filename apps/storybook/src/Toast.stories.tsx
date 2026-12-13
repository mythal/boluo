import type { Meta, StoryObj } from '@storybook/react-vite';
import ChevronDown from '@boluo/icons/ChevronDown';
import ChevronUp from '@boluo/icons/ChevronUp';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import Icon from '@boluo/ui/Icon';
import { Toast } from '@boluo/ui/Toast';
import { PingIcon } from '@boluo/ui/chat/PingIcon';

const meta: Meta<typeof Toast> = {
  title: 'Base/Toast',
  component: Toast,
  parameters: {
    layout: 'padded',
  },
};

export default meta;
type Story = StoryObj<typeof Toast>;

const noop = () => {
  // do nothing
};

const pingIcon = <PingIcon emoji="🎲" className="h-[18px] w-[18px]" />;

export const Basic: Story = {
  args: {
    children: 'Switched to Tiled View',
  },
};

export const Dismissible: Story = {
  args: {
    children: 'All changes are saved automatically.',
    onDismiss: noop,
  },
};

export const WithAction: Story = {
  args: {
    children: '2 extra panes collapsed to pills.',
    action: (
      <ButtonInline variant="primary" onClick={noop} className="shrink-0">
        Undo
      </ButtonInline>
    ),
    onDismiss: noop,
  },
};

export const ClickablePing: Story = {
  args: {
    icon: pingIcon,
    onClick: noop,
    onDismiss: noop,
    children: (
      <>
        <span className="truncate font-medium">Alice pinged a message</span>
        <span className="text-tooltip-text-secondary shrink-0 text-sm">+2</span>
        <Icon icon={ChevronUp} className="text-tooltip-text-secondary h-4 w-4 shrink-0" />
      </>
    ),
  },
};

export const Muted: Story = {
  args: {
    icon: pingIcon,
    muted: true,
    animate: false,
    onClick: noop,
    onDismiss: noop,
    children: (
      <>
        <span className="truncate font-normal">Bob pinged a message</span>
        <Icon icon={ChevronDown} className="text-tooltip-text-secondary h-4 w-4 shrink-0" />
      </>
    ),
  },
};

export const Showcase: Story = {
  render: () => (
    <div className="bg-pane-bg border-border-default flex max-w-lg flex-col items-center gap-3 rounded-md border p-6">
      <Toast animate={false}>Switched to Tiled View</Toast>
      <Toast
        animate={false}
        action={
          <ButtonInline variant="primary" onClick={noop} className="shrink-0">
            Undo
          </ButtonInline>
        }
        onDismiss={noop}
      >
        <span className="min-w-0">2 extra panes collapsed to pills.</span>
      </Toast>
      <Toast animate={false} icon={pingIcon} onClick={noop} onDismiss={noop} className="max-w-full">
        <span className="truncate font-medium">Alice pinged a message</span>
        <span className="text-tooltip-text-secondary shrink-0 text-sm">+2</span>
        <Icon icon={ChevronUp} className="text-tooltip-text-secondary h-4 w-4 shrink-0" />
      </Toast>
      <Toast
        animate={false}
        muted
        icon={pingIcon}
        onClick={noop}
        onDismiss={noop}
        className="max-w-full"
      >
        <span className="truncate font-normal">
          Archmage Bartholomew von Ravenscroft III pinged a message
        </span>
        <Icon icon={ChevronDown} className="text-tooltip-text-secondary h-4 w-4 shrink-0" />
      </Toast>
    </div>
  ),
};
