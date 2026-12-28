import { channelNameValidation } from '@boluo/common/validations';
import { type FC } from 'react';
import { useFormContext } from 'react-hook-form';
import { FormattedMessage, useIntl } from 'react-intl';
import { Field } from '@boluo/ui/Field';
import { TextInput } from '@boluo/ui/TextInput';

interface Props {
  spaceId: string;
  channelName?: string;
  autoFocus?: boolean;
}

export const ChannelNameField: FC<Props> = ({ spaceId, channelName, autoFocus }) => {
  const {
    register,
    formState: { errors },
  } = useFormContext<{ name: string }>();
  const intl = useIntl();
  return (
    <Field
      className="ChannelNameField"
      label={<FormattedMessage defaultMessage="Channel Name" />}
      error={errors.name?.message}
    >
      {(control) => (
        <TextInput
          {...control}
          autoFocus={autoFocus}
          {...register('name', channelNameValidation(intl, spaceId, channelName))}
        />
      )}
    </Field>
  );
};
