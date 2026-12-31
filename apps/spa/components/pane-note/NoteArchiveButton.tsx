import type { ApiError } from '@boluo/api';
import Archive from '@boluo/icons/Archive';
import ArchiveRestore from '@boluo/icons/ArchiveRestore';
import { Button } from '@boluo/ui/Button';
import { FieldError } from '@boluo/ui/Field';
import { type FC, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import type { DocumentMutations } from '../../documents/useDocumentMutations';
import { NoteSaveError } from './NoteSaveError';

interface Props {
  isArchived: boolean;
  setArchived: DocumentMutations['setArchived'];
}

export const NoteArchiveButton: FC<Props> = ({ isArchived, setArchived }) => {
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const handleClick = async () => {
    setIsSaving(true);
    setError(null);
    const result = await setArchived(!isArchived);
    setIsSaving(false);
    if (result.isErr) setError(result.err);
  };
  return (
    <div className="space-y-1">
      <Button small disabled={isSaving} onClick={() => void handleClick()}>
        {isArchived ? (
          <>
            <ArchiveRestore />
            <FormattedMessage defaultMessage="Unarchive" />
          </>
        ) : (
          <>
            <Archive />
            <FormattedMessage defaultMessage="Archive" />
          </>
        )}
      </Button>
      {error != null && (
        <FieldError small>
          <NoteSaveError error={error} />
        </FieldError>
      )}
    </div>
  );
};
