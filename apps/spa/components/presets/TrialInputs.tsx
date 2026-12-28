import { Field } from '@boluo/ui/Field';
import { TextInput } from '@boluo/ui/TextInput';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';

export interface TrialInput {
  id: string;
  name: string;
  text: string;
  isValid: boolean;
  acceptsDice?: boolean;
}

interface Props {
  inputs: readonly TrialInput[];
  onChange: (id: string, text: string) => void;
  onRoll: () => void;
}

export const TrialInputs: FC<Props> = ({ inputs, onChange, onRoll }) => {
  if (inputs.length === 0) return null;
  return (
    <fieldset className="border-border-subtle grid min-w-0 grid-cols-2 gap-2 rounded border px-3 pt-1 pb-3 @sm:grid-cols-3">
      <legend className="text-text-secondary px-1">
        <FormattedMessage defaultMessage="Example parameters" />
      </legend>
      {inputs.map(({ id, name, text, isValid, acceptsDice = false }) => (
        <Field key={id} label={<span className="block truncate">{name}</span>} invalid={!isValid}>
          {(control) => (
            <TextInput
              {...control}
              className="font-mono tabular-nums"
              autoComplete="off"
              inputMode={acceptsDice ? 'text' : 'numeric'}
              value={text}
              onChange={(event) => onChange(id, event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                // Otherwise, this would submit the form around it and save the preset.
                event.preventDefault();
                if (!event.nativeEvent.isComposing) onRoll();
              }}
            />
          )}
        </Field>
      ))}
    </fieldset>
  );
};
