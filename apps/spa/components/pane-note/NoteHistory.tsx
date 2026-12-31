import type { DocumentVersion } from '@boluo/api';
import { useQuerySpaceMembers } from '@boluo/hooks/useQuerySpaceMembers';
import ArrowLeft from '@boluo/icons/ArrowLeft';
import X from '@boluo/icons/X';
import { replaceText } from '@boluo/note/content';
import { Button } from '@boluo/ui/Button';
import { Failed } from '@boluo/ui/Failed';
import { Loading } from '@boluo/ui/Loading';
import clsx from 'clsx';
import { type FC, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { formatIntlDateTime } from '../../date';
import type { DocumentRef } from '../../documents/transport';
import type { NoteSession } from '../../notes/NoteSessions';
import { useDocumentVersions } from '../../documents/useDocumentVersions';
import { blockingError } from '../../scopes/queryError';
import { NameVersionForm } from './NameVersionForm';
import { NoteVersionPreview } from './NoteVersionPreview';

interface VersionItemProps {
  version: DocumentVersion;
  namedBy: string | undefined;
  isSelected: boolean;
  onSelect: () => void;
}

const VersionItem: FC<VersionItemProps> = ({ version, namedBy, isSelected, onSelect }) => {
  const intl = useIntl();
  const time = <time dateTime={version.created}>{formatIntlDateTime(intl, version.created)}</time>;
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={onSelect}
      className={clsx(
        'focus-visible:ring-border-focus block w-full cursor-pointer rounded border px-3 py-2 text-left text-sm focus-visible:ring-2 focus-visible:outline-none',
        isSelected
          ? 'bg-surface-interactive-active border-border-strong'
          : 'bg-surface-default border-border-default hover:bg-surface-interactive-hover',
      )}
    >
      {version.name === null ? (
        time
      ) : (
        <>
          <div className="font-bold wrap-anywhere">{version.name}</div>
          <div className="text-text-secondary text-xs">
            {time}
            {namedBy !== undefined && ` · ${namedBy}`}
          </div>
        </>
      )}
    </button>
  );
};

interface Props extends DocumentRef {
  session: NoteSession;
  /** Old versions of a note that cannot be edited can only be read. */
  canEdit: boolean;
  onClose: () => void;
  onRestored?: () => void;
}

/** Shows the list next to the selected version, or one after the other where there is no room. */
export const NoteHistory: FC<Props> = ({
  spaceId,
  documentId,
  session,
  canEdit,
  onClose,
  onRestored,
}) => {
  const note = { spaceId, documentId };
  const query = useDocumentVersions(note);
  const { data: members } = useQuerySpaceMembers(spaceId);
  const [selectedSeq, setSelectedSeq] = useState<number | null>(null);
  const error = blockingError(query);
  const versions = query.data;
  const selected = versions?.find(({ seq }) => seq === selectedSeq);

  const restore = (text: string) => {
    replaceText(session.content.ytext, text);
    onClose();
    onRestored?.();
  };

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">
          <FormattedMessage defaultMessage="Version history" />
        </h2>
        <Button small onClick={onClose}>
          <X />
          <FormattedMessage defaultMessage="Close" />
        </Button>
      </div>
      {error != null && (
        <Failed
          code={error.code}
          title={<FormattedMessage defaultMessage="The versions could not be loaded." />}
        />
      )}
      {versions == null && error == null && <Loading />}
      {versions != null && (
        <div className="grid items-start gap-4 @2xl:grid-cols-[15rem_minmax(0,1fr)]">
          <div className={clsx('space-y-3', selected && 'hidden @2xl:block')}>
            {canEdit && <NameVersionForm note={note} session={session} />}
            {versions.length === 0 ? (
              <p className="text-text-secondary text-sm">
                <FormattedMessage defaultMessage="No versions yet. Versions are saved automatically as you edit." />
              </p>
            ) : (
              <ul className="space-y-1.5">
                {versions.map((version) => (
                  <li key={version.seq}>
                    <VersionItem
                      version={version}
                      namedBy={
                        version.namedBy ? members?.[version.namedBy]?.user.nickname : undefined
                      }
                      isSelected={version.seq === selectedSeq}
                      onSelect={() => setSelectedSeq(version.seq)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
          {selected && (
            <div className="space-y-3">
              <div className="@2xl:hidden">
                <Button small onClick={() => setSelectedSeq(null)}>
                  <ArrowLeft />
                  <FormattedMessage defaultMessage="All versions" />
                </Button>
              </div>
              <NoteVersionPreview
                key={selected.seq}
                note={note}
                version={selected}
                onRestore={canEdit ? restore : null}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
};
