import { type FC } from 'react';
import { useFormContext } from 'react-hook-form';
import { FormattedMessage, useIntl } from 'react-intl';
import { Field } from '@boluo/ui/Field';
import { TextArea } from '@boluo/ui/TextInput';

interface Props {
  autoFocus?: boolean;
}

export const TopicField: FC<Props> = ({ autoFocus }) => {
  const { register } = useFormContext();
  const intl = useIntl();
  const placeholder = intl.formatMessage({
    defaultMessage: 'e.g. A group of kobolds tried to attack us',
  });

  return (
    <Field
      className="TopicField"
      label={<FormattedMessage defaultMessage="Topic" />}
      hint={
        <FormattedMessage defaultMessage="Topics can be used to record and remind you of what you are currently focused on." />
      }
    >
      {(control) => (
        <TextArea
          {...control}
          autoGrow
          autoFocus={autoFocus}
          {...register('topic')}
          placeholder={placeholder}
        />
      )}
    </Field>
  );
};
