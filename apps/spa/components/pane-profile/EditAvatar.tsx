/* eslint-disable @next/next/no-img-element */
import { useQueryAppSettings } from '@boluo/hooks/useQueryAppSettings';
import Upload from '@boluo/icons/Upload';
import X from '@boluo/icons/X';
import { Button } from '@boluo/ui/Button';
import { Avatar } from '@boluo/ui/users/Avatar';
import { type FC, useCallback, useRef } from 'react';
import { useWatch } from 'react-hook-form';
import { useIntl } from 'react-intl';
import { useObjectUrl } from '../../hooks/useObjectUrl';
import {
  formatMediaError,
  mediaToCropMaxSizeMb,
  supportedMediaType,
  validateMediaToCrop,
} from '../../media';
import type { ProfileEditSchema } from './PaneProfileEdit';

interface Props {
  userId: string;
  avatar: string | File | null | undefined;
  disabled: boolean;
  onChange: (avatar: string | File | null | undefined) => void;
  onSelectFile: (file: File) => void;
  onError: (message: string | null) => void;
}

export const EditAvatar: FC<Props> = ({
  userId,
  avatar,
  disabled,
  onChange,
  onSelectFile,
  onError,
}) => {
  const { data: appSettings } = useQueryAppSettings();
  const intl = useIntl();
  const avatarLabel = intl.formatMessage({ defaultMessage: 'Avatar' });
  const changeAvatarLabel = intl.formatMessage({ defaultMessage: 'Change Avatar' });
  const removeAvatarLabel = intl.formatMessage({ defaultMessage: 'Remove Avatar' });
  const nickname = useWatch<Pick<ProfileEditSchema, 'nickname'>>({ name: 'nickname' });
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const removeAvatar = useCallback(() => {
    onError(null);
    onChange(null);
  }, [onChange, onError]);
  const triggerUpload = useCallback(() => fileInputRef.current?.click(), []);
  const selectedFileDataUrl = useObjectUrl(avatar instanceof File ? avatar : null);

  return (
    <div className="relative inline-flex @xs:float-right">
      {selectedFileDataUrl ? (
        <img
          alt={avatarLabel}
          src={selectedFileDataUrl}
          onClick={triggerUpload}
          className="h-24 w-24 cursor-pointer rounded-md object-cover"
        />
      ) : (
        <Avatar
          id={userId}
          name={nickname}
          avatarId={typeof avatar === 'string' ? avatar : null}
          size="6rem"
          className="cursor-pointer rounded-md"
          onClick={triggerUpload}
          mediaUrls={appSettings}
        />
      )}
      <div className="absolute right-1 bottom-1 flex gap-1">
        <input
          hidden
          disabled={disabled}
          aria-hidden
          type="file"
          accept={supportedMediaType.join(',')}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            const validation = validateMediaToCrop(file);
            if (!validation.isOk) {
              onError(formatMediaError(intl, validation.err, mediaToCropMaxSizeMb));
              return;
            }
            onError(null);
            onSelectFile(file);
          }}
          ref={fileInputRef}
        />
        {avatar != null && (
          <Button
            type="button"
            small
            disabled={disabled}
            aria-label={removeAvatarLabel}
            title={removeAvatarLabel}
            onClick={removeAvatar}
          >
            <X />
          </Button>
        )}
        <Button
          type="button"
          small
          disabled={disabled}
          aria-label={changeAvatarLabel}
          title={changeAvatarLabel}
          onClick={triggerUpload}
        >
          <Upload />
        </Button>
      </div>
    </div>
  );
};
