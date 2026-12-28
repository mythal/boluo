import { type FC } from 'react';
import { useFormContext } from 'react-hook-form';
import { FormattedMessage } from 'react-intl';
import { Field } from '@boluo/ui/Field';
import { TextArea } from '@boluo/ui/TextInput';
import { type ProfileEditSchema } from './PaneProfileEdit';

export const BioField: FC = () => {
  const { register } = useFormContext<ProfileEditSchema>();
  return (
    <Field small className="max-w-md" label={<FormattedMessage defaultMessage="Bio" />}>
      {(control) => <TextArea {...control} {...register('bio')} autoGrow />}
    </Field>
  );
};
