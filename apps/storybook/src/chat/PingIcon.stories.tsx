import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { PING_EMOJIS, PingIcon } from '@boluo/ui/chat/PingIcon';

const meta: Meta<typeof PingIcon> = {
  title: 'Chat/PingIcon',
  component: PingIcon,
  parameters: {
    layout: 'padded',
  },
};

export default meta;
type Story = StoryObj<typeof PingIcon>;

const AnimatedPreview = () => {
  const [runId, setRunId] = useState(0);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <span className="text-text-muted text-xs">Hover icons to preview, or replay active:</span>
        <ButtonInline onClick={() => setRunId((n) => n + 1)}>Replay</ButtonInline>
      </div>
      {(['h-3.5 w-3.5', 'h-4 w-4', 'h-5 w-5', 'h-8 w-8', 'h-12 w-12'] as const).map((size) => (
        <div key={size} className="flex flex-wrap items-center gap-4">
          <span className="text-text-muted w-24 font-mono text-xs">{size}</span>
          <div className="bg-surface-raised border-border-default flex items-center gap-2 rounded border px-3 py-2">
            {PING_EMOJIS.map((emoji) => (
              <button
                key={`${emoji}-${runId}`}
                type="button"
                className="group/ping hover:bg-surface-interactive-hover flex cursor-pointer items-center justify-center rounded-sm p-1"
              >
                <PingIcon emoji={emoji} animate={runId > 0 ? 'active' : 'hover'} className={size} />
              </button>
            ))}
          </div>
          <div className="bg-tooltip-bg border-tooltip-border flex items-center gap-2 rounded border px-3 py-2">
            {PING_EMOJIS.map((emoji) => (
              <button
                key={`${emoji}-${runId}`}
                type="button"
                className="group/ping flex cursor-pointer items-center justify-center rounded-sm p-1 hover:bg-white/10"
              >
                <PingIcon emoji={emoji} animate={runId > 0 ? 'active' : 'hover'} className={size} />
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};

export const Showcase: Story = {
  render: () => <AnimatedPreview />,
};
