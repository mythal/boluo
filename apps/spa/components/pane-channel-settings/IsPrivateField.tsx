import { type FC } from 'react';
import { useFormContext } from 'react-hook-form';
import { FormattedMessage } from 'react-intl';
import { ChoiceField } from '@boluo/ui/Field';
import { type FormSchema } from '../pane-create-channel/PaneCreateChannel';

export const IsSecretField: FC = () => {
  const { register } = useFormContext<FormSchema, 'isSecret'>();
  return (
    <ChoiceField
      className="IsSecretField"
      label={<FormattedMessage defaultMessage="Is secret channel?" />}
      hint={
        <FormattedMessage defaultMessage="Secret channels are only accessible by invitation." />
      }
    >
      {(control) => <input type="checkbox" {...control} {...register('isSecret')} />}
    </ChoiceField>
  );
};
