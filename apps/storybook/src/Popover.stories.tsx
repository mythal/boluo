import { Button } from '@boluo/ui/Button';
import { Popover } from '@boluo/ui/Popover';
import { type PopoverOptions, usePopover } from '@boluo/ui/hooks/usePopover';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';

const Example = ({ placement, hasArrow }: Pick<PopoverOptions, 'placement' | 'hasArrow'>) => {
  const [open, setOpen] = useState(true);
  const popover = usePopover({ open, onOpenChange: setOpen, placement, hasArrow });
  return (
    <>
      <Button active={open} {...popover.triggerProps}>
        Open
      </Button>
      <Popover popover={popover} className="w-64 p-3">
        A popover stays inside the window and closes with Escape.
      </Popover>
    </>
  );
};

const meta: Meta<typeof Example> = {
  title: 'Base/Popover',
  component: Example,
  parameters: { layout: 'centered' },
};

export default meta;
type Story = StoryObj<typeof Example>;

export const Below: Story = { args: { placement: 'bottom-end' } };

export const Above: Story = { args: { placement: 'top-start' } };

export const Arrow: Story = { args: { placement: 'left-start', hasArrow: true } };
