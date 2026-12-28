import { type FC } from 'react';
import { useFormContext } from 'react-hook-form';
import { FormattedMessage } from 'react-intl';
import { ChoiceField } from '@boluo/ui/Field';
import { type ChannelSettingsForm } from './form';

export const IsArchivedField: FC = () => {
  const { register } = useFormContext<ChannelSettingsForm>();

  return (
    <ChoiceField
      className="IsArchivedField"
      label={<FormattedMessage defaultMessage="Archive this channel" />}
      hint={
        <FormattedMessage defaultMessage="Archived channels are hidden from the list by default." />
      }
    >
      {(control) => <input type="checkbox" {...control} {...register('isArchived')} />}
    </ChoiceField>
  );
};
