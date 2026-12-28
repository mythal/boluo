import { type FC } from 'react';
import { useFormContext } from 'react-hook-form';
import { FormattedMessage } from 'react-intl';
import { TextArea } from '@boluo/ui/TextInput';
import { type ProfileEditSchema } from './PaneProfileEdit';

export const BioField: FC = () => {
  const { register } = useFormContext<ProfileEditSchema>();
  return (
    <label className="flex max-w-md flex-col gap-1">
      <span className="text-text-secondary text-sm">
        <FormattedMessage defaultMessage="Bio" />
      </span>
      <TextArea {...register('bio')} autoGrow />
    </label>
  );
};
