import { type FC, useCallback, useSyncExternalStore } from 'react';
import { FormattedMessage } from 'react-intl';
import type { DocumentRef } from '../../documents/transport';
import type { NoteSession } from '../../notes/NoteSessions';
import { NameVersionForm as DocumentNameVersionForm } from '../documents/NameVersionForm';

interface Props {
  note: DocumentRef;
  session: NoteSession;
}

export const NameVersionForm: FC<Props> = ({ note, session }) => {
  const { ytext } = session.content;
  const subscribeEmpty = useCallback(
    (onChange: () => void) => {
      ytext.observe(onChange);
      return () => ytext.unobserve(onChange);
    },
    [ytext],
  );
  const isEmpty = useSyncExternalStore(subscribeEmpty, () => ytext.length === 0);

  return (
    <DocumentNameVersionForm
      document={note}
      flush={() => session.flush()}
      emptyHint={isEmpty ? <FormattedMessage defaultMessage="This note is empty." /> : null}
    />
  );
};
