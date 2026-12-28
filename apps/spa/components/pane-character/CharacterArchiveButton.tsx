import type { Character } from '@boluo/api';
import { useQueryCharacterUsages } from '@boluo/hooks/useQueryCharacterUsages';
import Archive from '@boluo/icons/Archive';
import ArchiveRestore from '@boluo/icons/ArchiveRestore';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { useState, type FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { ConfirmPopover } from '../ConfirmPopover';

interface Props {
  character: Character;
  disabled?: boolean;
  onSetArchived: (archived: boolean) => Promise<void>;
}

interface MutationFailure {
  message: string;
  targetArchived: boolean;
}

export const CharacterArchiveButton: FC<Props> = ({
  character,
  disabled = false,
  onSetArchived,
}) => {
  const intl = useIntl();
  const archived = character.archivedAt != null;
  const {
    data: usages,
    error,
    isLoading,
  } = useQueryCharacterUsages(
    archived ? undefined : character.spaceId,
    archived ? undefined : character.id,
  );
  const [isConfirming, setIsConfirming] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [mutationFailure, setMutationFailure] = useState<MutationFailure | null>(null);
  const handleOpenChange = (open: boolean) => {
    if (!open) setMutationFailure(null);
    setIsConfirming(open);
  };
  const usageCount = new Set(usages?.map(({ user }) => user.id)).size;
  const shouldConfirm = usageCount > 0 || error != null;

  const run = async (nextArchived: boolean) => {
    setIsUpdating(true);
    setMutationFailure(null);
    try {
      await onSetArchived(nextArchived);
      setIsConfirming(false);
    } catch (cause) {
      setMutationFailure({
        message:
          cause instanceof Error
            ? cause.message
            : intl.formatMessage({ defaultMessage: 'Failed to update character' }),
        targetArchived: nextArchived,
      });
      setIsConfirming(true);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleClick = () => {
    if (archived) {
      void run(false);
    } else if (shouldConfirm) {
      handleOpenChange(!isConfirming);
    } else {
      void run(true);
    }
  };

  const label = archived ? (
    <FormattedMessage defaultMessage="Unarchive" />
  ) : (
    <FormattedMessage defaultMessage="Archive" />
  );
  return (
    <ConfirmPopover
      open={isConfirming}
      onOpenChange={handleOpenChange}
      opensOnTrigger={false}
      className="w-72"
      trigger={(props) => (
        <PaneHeaderButton
          isLoading={isUpdating}
          disabled={disabled || (!archived && isLoading)}
          onClick={handleClick}
          title={
            archived
              ? intl.formatMessage({ defaultMessage: 'Unarchive character' })
              : intl.formatMessage({ defaultMessage: 'Archive character' })
          }
          {...props}
        >
          {archived ? <ArchiveRestore /> : <Archive />}
          <span className="hidden text-xs @md:inline">{label}</span>
        </PaneHeaderButton>
      )}
      confirmLabel={
        mutationFailure == null ? (
          <FormattedMessage defaultMessage="Archive" />
        ) : (
          <FormattedMessage defaultMessage="Retry" />
        )
      }
      onConfirm={() => void run(mutationFailure?.targetArchived ?? true)}
      isConfirming={isUpdating}
    >
      {mutationFailure != null ? (
        <span className="text-state-danger-text">{mutationFailure.message}</span>
      ) : usageCount > 0 ? (
        <FormattedMessage
          defaultMessage="This character is currently used by {usageCount, plural, one {# member} other {# members}}. Archiving it will unbind it from their channels. Are you sure?"
          values={{ usageCount }}
        />
      ) : (
        <FormattedMessage defaultMessage="Archiving this character will unbind it from any channels where it is currently in use. Are you sure?" />
      )}
    </ConfirmPopover>
  );
};
