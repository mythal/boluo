import type { ApiError, User } from '@boluo/api';
import { post } from '@boluo/api-browser';
import { Button } from '@boluo/ui/Button';
import { ErrorMessageBox } from '@boluo/ui/ErrorMessageBox';
import { neverMind } from '@boluo/utils/function';
import { type FC, useState } from 'react';
import { Controller, FormProvider, useForm } from 'react-hook-form';
import { FormattedMessage } from 'react-intl';
import { PaneLink } from '../PaneLink';
import { useSWRConfig } from 'swr';
import useSWRMutation from 'swr/mutation';
import { uploadWithoutCompression } from '../../media';
import { ErrorDisplay } from '../ErrorDisplay';
import { ImageCropper } from '../image-crop/ImageCropper';
import { PaneFooterBox } from '../PaneFooterBox';
import { BioField } from './BioField';
import { EditAvatar } from './EditAvatar';
import { NicknameField } from './NicknameField';
import { ShowUsername } from './ShowUsername';

interface Props {
  me: User;
  onSuccess: () => void;
  avatarToCrop: File | null;
  onAvatarToCropChange: (file: File | null) => void;
}

export interface ProfileEditSchema {
  nickname: string;
  avatar: File | string | null;
  bio: string;
}

export const PaneProfileEdit: FC<Props> = ({
  me,
  avatarToCrop,
  onAvatarToCropChange,
  onSuccess,
}) => {
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const form = useForm<ProfileEditSchema>({
    defaultValues: { nickname: me.nickname, avatar: me.avatarId, bio: me.bio },
  });
  const { mutate } = useSWRConfig();
  const key = ['/users/query', null] as const;
  const {
    trigger: editUser,
    error,
    isMutating,
  } = useSWRMutation<User, ApiError, typeof key, ProfileEditSchema>(
    key,
    async (_, { arg: { avatar, nickname, bio } }) => {
      let avatarId: string | null | undefined = undefined;

      if (avatar instanceof File) {
        const uploadResult = await uploadWithoutCompression(avatar);
        const media = uploadResult.unwrap();
        avatarId = media.mediaId;
      } else if (avatar == null && me.avatarId) {
        const result = await post('/users/remove_avatar', null, null);
        result.unwrap();
      }
      if (nickname !== me.nickname) {
        nickname = nickname.trim();
      }

      const editResult = await post('/users/edit', null, { nickname, avatar: avatarId, bio });
      editResult.unwrap();
      return editResult.unwrap();
    },
    {
      onSuccess: () => {
        void mutate(['/users/query', null]);
        void mutate(['/users/query', me.id]);
        onSuccess();
      },
    },
  );
  const handleFormSubmit = form.handleSubmit((formData) => {
    setAvatarError(null);
    void editUser(formData).catch(neverMind);
  });
  const disabled = !form.formState.isDirty || isMutating;
  return (
    <FormProvider {...form}>
      {avatarToCrop != null && (
        <ImageCropper
          file={avatarToCrop}
          purpose="avatar"
          onConfirm={(croppedFile) => {
            form.setValue('avatar', croppedFile, { shouldDirty: true });
            onAvatarToCropChange(null);
          }}
          onCancel={() => onAvatarToCropChange(null)}
        />
      )}
      <div className={avatarToCrop != null ? 'hidden' : undefined}>
        {error && (
          <div className="px-pane py-2">
            <ErrorDisplay error={error} type="banner" />
          </div>
        )}
        {avatarError != null && (
          <div className="px-pane py-2">
            <ErrorMessageBox>{avatarError}</ErrorMessageBox>
          </div>
        )}
        <form onSubmit={handleFormSubmit}>
          <div className="p-pane">
            <div className="pb-12">
              <Controller<ProfileEditSchema>
                name="avatar"
                render={({ field: { onChange, value } }) => (
                  <EditAvatar
                    userId={me.id}
                    avatar={value}
                    disabled={isMutating}
                    onChange={onChange}
                    onSelectFile={onAvatarToCropChange}
                    onError={setAvatarError}
                  />
                )}
              />
              <div className="flex flex-col gap-2 pr-4">
                <ShowUsername username={me.username} />
                <NicknameField nickname={me.nickname || ''} />
                <BioField />
              </div>
            </div>
            <div className="text-text-muted">
              <FormattedMessage
                defaultMessage="You can change default message color in the <link>Settings</link>."
                values={{
                  link: (chunks) => (
                    // Docked settings would replace this pane and drop the unsaved edits.
                    <PaneLink pane={{ type: 'SETTINGS' }} placement="modal">
                      {chunks}
                    </PaneLink>
                  ),
                }}
              />
            </div>
          </div>

          <PaneFooterBox>
            <Button type="button" onClick={onSuccess}>
              <FormattedMessage defaultMessage="Cancel" />
            </Button>
            <Button type="submit" variant="primary" disabled={disabled}>
              <FormattedMessage defaultMessage="Save Changes" />
            </Button>
          </PaneFooterBox>
        </form>
      </div>
    </FormProvider>
  );
};
