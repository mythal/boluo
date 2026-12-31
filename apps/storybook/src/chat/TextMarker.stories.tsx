import type { Meta, StoryObj } from '@storybook/react-vite';
import { TextMarker } from '@boluo/ui/chat/TextMarker';

const meta: Meta<typeof TextMarker> = {
  title: 'Chat/TextMarker',
  component: TextMarker,
  args: { onActivate: () => alert('Activated') },
  render: (args) => (
    <p className="w-64">
      At dawn you see <TextMarker {...args} />, and beyond it the{' '}
      <a href="https://example.com" className="underline underline-offset-2">
        road
      </a>{' '}
      to the east.
    </p>
  ),
};

export default meta;
type Story = StoryObj<typeof TextMarker>;

export const Short: Story = { args: { children: 'Silver Castle' } };

export const WrapsWithTheText: Story = {
  args: { children: 'the castle of the lord who has not slept for a hundred years' },
};
