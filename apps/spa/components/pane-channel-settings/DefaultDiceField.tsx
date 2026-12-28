import { type FC } from 'react';
import { useController } from 'react-hook-form';
import { FormattedMessage } from 'react-intl';
import { Field } from '@boluo/ui/Field';
import { DiceSelect } from '@boluo/ui/DiceSelect';

export const DEFAULT_DICE_TYPE = 'd20';

export const DefaultDiceField: FC = () => {
  const {
    field: { value, onChange },
  } = useController<{ defaultDiceType: string }>({
    name: 'defaultDiceType',
    defaultValue: DEFAULT_DICE_TYPE,
  });
  return (
    <Field
      className="DefaultDiceField"
      label={<FormattedMessage defaultMessage="Default Dice" />}
      hint={
        <FormattedMessage
          defaultMessage="When you type 1{value}, you can simplify it to 1d."
          values={{ value: value ?? DEFAULT_DICE_TYPE }}
        />
      }
    >
      {(control) => (
        <DiceSelect {...control} value={value ?? DEFAULT_DICE_TYPE} onChange={onChange} />
      )}
    </Field>
  );
};
