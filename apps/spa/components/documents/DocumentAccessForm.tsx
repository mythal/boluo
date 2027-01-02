import type { DocumentMetadata, ResourceAccess } from '@boluo/api';
import { Button } from '@boluo/ui/Button';
import { FieldError } from '@boluo/ui/Field';
import { shallowEqual } from '@boluo/utils/equal';
import type { FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { useAccessOptions } from '../../access/useResourceAccess';
import type { DocumentMutations } from '../../documents/useDocumentMutations';
import { useFieldDraft } from '../../documents/useFieldDraft';
import { DocumentAccessFields } from './DocumentAccessFields';
import { DocumentSaveError } from './DocumentSaveError';
import { OvertakenNotice } from './OvertakenNotice';

interface Props {
  document: DocumentMetadata;
  edit: DocumentMutations['edit'];
}

/** Not saved while choosing, because a policy alone may show a secret to the wrong channel. */
export const DocumentAccessForm: FC<Props> = ({ document, edit }) => {
  const draft = useFieldDraft<ResourceAccess>({
    current: { accessPolicy: document.accessPolicy, accessChannelId: document.accessChannelId },
    isSame: shallowEqual,
    save: (access, base) => edit({ type: 'SetAccess', access, base }),
  });
  const { value: access, phase } = draft;
  const isSaving = phase.type === 'Saving';
  const options = useAccessOptions(document.spaceId, document.creatorId);
  const isLockedOut = draft.isEdited && options.locksOut(access);

  return (
    <div className="space-y-3">
      <DocumentAccessFields
        access={access}
        options={options}
        isLockedOut={isLockedOut}
        disabled={isSaving}
        kind={document.kind}
        onChange={draft.change}
      />
      {phase.type === 'Failed' && (
        <FieldError small>
          <DocumentSaveError error={phase.error} kind={document.kind} />
        </FieldError>
      )}
      {draft.isOvertaken ? (
        <OvertakenNotice
          disabled={isSaving || isLockedOut}
          onDiscard={draft.discard}
          onOverwrite={() => void draft.overwrite()}
        >
          <FormattedMessage defaultMessage="Someone else changed the access while you were editing." />
        </OvertakenNotice>
      ) : (
        draft.isEdited && (
          <div className="flex justify-end gap-1.5">
            <Button small disabled={isSaving} onClick={draft.discard}>
              <FormattedMessage defaultMessage="Cancel" />
            </Button>
            <Button
              small
              variant="primary"
              disabled={isSaving || isLockedOut}
              onClick={() => void draft.commit()}
            >
              <FormattedMessage defaultMessage="Change access" />
            </Button>
          </div>
        )
      )}
    </div>
  );
};
