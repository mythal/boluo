import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '@boluo/ui/Button';
import { ChoiceField, Field, FieldError, FieldGroup, FieldStatus } from '@boluo/ui/Field';
import { Select } from '@boluo/ui/Select';
import { TextArea, TextInput } from '@boluo/ui/TextInput';

const meta: Meta<typeof Field> = {
  title: 'Base/Field',
  component: Field,
  args: {
    label: 'Channel name',
    children: (control) => <TextInput {...control} />,
  },
  decorators: [
    (Story) => (
      <div className="bg-pane-bg flex w-80 flex-col gap-4 rounded-sm border p-4">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof Field>;

export const Basic: Story = {};

export const WithHint: Story = {
  args: { hint: 'Members see this name in the sidebar.' },
};

export const WithError: Story = {
  args: {
    hint: 'Members see this name in the sidebar.',
    error: 'This name is already taken by another channel in the same space.',
  },
};

export const Small: Story = {
  args: { ...WithError.args, small: true, children: (control) => <TextInput small {...control} /> },
};

export const Aside: Story = {
  args: {
    label: 'Modifier',
    aside: <code className="text-text-muted truncate font-mono text-sm">+STR</code>,
  },
};

export const Status: Story = {
  args: {
    label: 'Expression',
    invalid: true,
    hint: (
      <FieldStatus>
        <FieldError>Use parentheses.</FieldError>
        <Button small>Change to (1d6)</Button>
      </FieldStatus>
    ),
  },
};

export const OtherControls: Story = {
  render: () => (
    <>
      <Field label="Theme">
        {(control) => (
          <Select {...control}>
            <option>Light</option>
            <option>Dark</option>
          </Select>
        )}
      </Field>
      <Field label="Description" error="The description is too long.">
        {(control) => <TextArea autoGrow {...control} />}
      </Field>
    </>
  ),
};

export const Group: Story = {
  render: () => (
    <FieldGroup label="Bonus dice" hint="Applies to the next roll." error="Choose one.">
      <div className="flex gap-1">
        <Button small>None</Button>
        <Button small>One</Button>
        <Button small>Two</Button>
      </div>
    </FieldGroup>
  ),
};

export const Choices: Story = {
  render: () => (
    <>
      <ChoiceField label="Secret channel" hint="Only accessible by invitation.">
        {(control) => <input type="checkbox" {...control} />}
      </ChoiceField>
      <ChoiceField small label="All members can edit">
        {(control) => <input type="checkbox" {...control} />}
      </ChoiceField>
    </>
  ),
};
