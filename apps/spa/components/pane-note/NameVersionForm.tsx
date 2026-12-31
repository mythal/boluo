import { explainError } from '@boluo/locale/errors';
import { Button } from '@boluo/ui/Button';
import { Field } from '@boluo/ui/Field';
import { TextInput } from '@boluo/ui/TextInput';
import { type FC, type SyntheticEvent, useCallback, useState, useSyncExternalStore } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import type { DocumentRef } from '../../documents/transport';
import { useDocumentMutations } from '../../documents/useDocumentMutations';
import type { NoteSession } from '../../notes/NoteSessions';

// Keep this aligned with the server's Document validators.
const VERSION_NAME_MAX_LENGTH = 100;

interface Props {
  note: DocumentRef;
  session: NoteSession;
}

export const NameVersionForm: FC<Props> = ({ note, session }) => {
  const intl = useIntl();
  const { nameVersion } = useDocumentMutations({ spaceId: note.spaceId, id: note.documentId });
  const [name, setName] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trimmedName = name.trim();
  const { ytext } = session.content;
  const subscribeEmpty = useCallback(
    (onChange: () => void) => {
      ytext.observe(onChange);
      return () => ytext.unobserve(onChange);
    },
    [ytext],
  );
  const isEmpty = useSyncExternalStore(subscribeEmpty, () => ytext.length === 0);

  const saveAndName = async (submittedName: string): Promise<string | null> => {
    if (!(await session.flush())) {
      return intl.formatMessage({ defaultMessage: 'Recent changes could not be saved.' });
    }
    const result = await nameVersion(submittedName);
    if (result.isOk) return null;
    return result.err.code === 'CONFLICT'
      ? intl.formatMessage({
          defaultMessage: 'This version was already named by someone else.',
        })
      : explainError(intl, result.err);
  };

  const handleSubmit = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (trimmedName === '' || isSaving) return;
    const submittedInput = name;
    const submittedName = trimmedName;
    setIsSaving(true);
    const failure = await saveAndName(submittedName);
    setIsSaving(false);
    setError(failure);
    if (failure !== null) return;
    setName((current) => (current === submittedInput ? '' : current));
  };

  return (
    <form onSubmit={(event) => void handleSubmit(event)}>
      <Field
        small
        label={<FormattedMessage defaultMessage="Name the current version" />}
        hint={
          isEmpty ? (
            <FormattedMessage defaultMessage="This note is empty." />
          ) : (
            <FormattedMessage defaultMessage="Named versions are kept forever." />
          )
        }
        error={error}
      >
        {(control) => (
          <div className="flex gap-1.5">
            <TextInput
              {...control}
              small
              value={name}
              maxLength={VERSION_NAME_MAX_LENGTH}
              disabled={isEmpty || isSaving}
              onChange={(event) => setName(event.target.value)}
              className="min-w-0 grow"
            />
            <Button
              small
              type="submit"
              className="shrink-0"
              disabled={isEmpty || trimmedName === '' || isSaving}
            >
              <FormattedMessage defaultMessage="Save" />
            </Button>
          </div>
        )}
      </Field>
    </form>
  );
};
