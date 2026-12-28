import { type FC } from 'react';
import { useFormContext } from 'react-hook-form';
import { FormattedMessage, useIntl } from 'react-intl';
import { Field } from '@boluo/ui/Field';
import { TextInput } from '@boluo/ui/TextInput';
import { nickname as nicknameValidation } from '@boluo/common/validations';
import { type ProfileEditSchema } from './PaneProfileEdit';

interface Props {
  nickname: string;
}

export const NicknameField: FC<Props> = ({ nickname }) => {
  const intl = useIntl();
  const {
    register,
    formState: { errors },
  } = useFormContext<ProfileEditSchema>();
  return (
    <Field
      small
      className="max-w-md"
      label={<FormattedMessage defaultMessage="Nickname" />}
      error={errors.nickname?.message}
    >
      {(control) => (
        <TextInput
          {...control}
          defaultValue={nickname}
          {...register('nickname', nicknameValidation(intl))}
        />
      )}
    </Field>
  );
};
