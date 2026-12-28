import { type FC } from 'react';
import { useFormContext } from 'react-hook-form';
import { FormattedMessage, useIntl } from 'react-intl';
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
    <label className="flex max-w-md flex-col gap-1">
      <span className="text-text-secondary text-sm">
        <FormattedMessage defaultMessage="Nickname" />
      </span>
      <TextInput
        defaultValue={nickname}
        {...register('nickname', nicknameValidation(intl))}
        variant={errors.nickname == null ? 'normal' : 'error'}
      />
      {errors.nickname && (
        <span className="text-state-danger-text text-xs">{errors.nickname.message}</span>
      )}
    </label>
  );
};
