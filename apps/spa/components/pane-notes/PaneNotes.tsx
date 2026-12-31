import type { DocumentListItem } from '@boluo/api';
import { useQueryAppSettings } from '@boluo/hooks/useQueryAppSettings';
import { useQueryAsset } from '@boluo/hooks/useQueryAsset';
import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import { useQueryDocuments } from '@boluo/hooks/useQueryDocuments';
import { useMySpaceMember } from '@boluo/hooks/useQueryMySpaceMember';
import { useQuerySpaceMembers } from '@boluo/hooks/useQuerySpaceMembers';
import Archive from '@boluo/icons/Archive';
import MoundShovel from '@boluo/icons/MoundShovel';
import NotebookText from '@boluo/icons/NotebookText';
import Plus from '@boluo/icons/Plus';
import { findCoverImage } from '@boluo/note';
import { Badge } from '@boluo/ui/Badge';
import { Button } from '@boluo/ui/Button';
import { ChoiceField } from '@boluo/ui/Field';
import { Failed } from '@boluo/ui/Failed';
import Icon from '@boluo/ui/Icon';
import { Loading } from '@boluo/ui/Loading';
import { TextInput } from '@boluo/ui/TextInput';
import { getMediaUrl, getThumbnailUrl } from '@boluo/utils/media';
import {
  cropToCoverObjectPosition,
  resolvePortraitFocalCrop,
} from '@boluo/utils/portrait-focal-crop';
import clsx from 'clsx';
import { useSetAtom } from 'jotai';
import { type FC, memo, type SyntheticEvent, useEffect, useMemo, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useIsMobileViewport } from '../../breakpoint';
import { formatIntlDateTime, formatRelativeDateTime } from '../../date';
import { lastModified } from '../../documents/metadata';
import { useLiveNotePreview } from '../../documents/useLiveNotePreview';
import { useIsPaneOpen, useOpenPane } from '../../hooks/useOpenPane';
import { collectTags, filterNotes } from '../../notes/filter';
import { editOpenNoteAtom } from '../../state/view.atoms';
import { AccessSummary } from '../access/AccessFields';
import { NoteTitle } from '../notes/NoteTitle';
import { preloadPaneNote } from '../pane-note/loadPaneNote';
import { PERMANENT_QUERY_CONFIG } from '../pane/queryConfig';
import { PaneBox } from '../PaneBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { CreateNoteForm } from './CreateNoteForm';

const RELATIVE_TIME_TICK_MS = 60_000;

const COVER_FADE_MASK = {
  maskImage:
    'linear-gradient(to left, black 0%, black 28%, rgb(0 0 0 / 0.55) 62%, transparent 100%)',
} as const;

interface CoverCandidate {
  readonly src: string;
  readonly anonymous: boolean;
}

const CoverImage: FC<{ candidates: readonly CoverCandidate[] }> = ({ candidates }) => {
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [objectPosition, setObjectPosition] = useState<string | undefined>(undefined);
  const candidate = candidates[index];
  if (candidate === undefined) return null;

  const handleLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    const img = event.currentTarget;
    const crop = candidate.anonymous ? resolvePortraitFocalCrop(candidate.src, img) : null;
    setObjectPosition(
      crop == null
        ? undefined
        : cropToCoverObjectPosition(
            crop,
            img.naturalWidth,
            img.naturalHeight,
            img.clientWidth,
            img.clientHeight,
          ),
    );
    setLoaded(true);
  };

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 right-0 w-1/2 max-w-52 select-none"
      style={COVER_FADE_MASK}
    >
      <img
        key={`${candidate.src}\0${candidate.anonymous ? 'cors' : 'plain'}`}
        crossOrigin={candidate.anonymous ? 'anonymous' : undefined}
        src={candidate.src}
        alt=""
        loading="lazy"
        decoding="async"
        className={clsx(
          'h-full w-full object-cover object-[50%_20%] transition-opacity duration-200',
          loaded ? 'opacity-55 group-hover:opacity-70' : 'opacity-0',
        )}
        style={objectPosition == null ? undefined : { objectPosition }}
        onLoad={handleLoad}
        onError={() => {
          setLoaded(false);
          setObjectPosition(undefined);
          setIndex((current) => current + 1);
        }}
      />
    </div>
  );
};

const NoteCardCover: FC<{ mediaId: string }> = ({ mediaId }) => {
  const { data: settings } = useQueryAppSettings();
  const originalUrl = settings?.mediaUrl ? getMediaUrl(settings.mediaUrl, mediaId) : null;
  const thumbnailUrl = getThumbnailUrl(settings, mediaId, 'small') ?? originalUrl;
  const candidates = useMemo<readonly CoverCandidate[]>(() => {
    if (thumbnailUrl == null) return [];
    const list: CoverCandidate[] = [{ src: thumbnailUrl, anonymous: true }];
    if (originalUrl != null && thumbnailUrl !== originalUrl) {
      list.push({ src: originalUrl, anonymous: true });
    }
    list.push({ src: originalUrl ?? thumbnailUrl, anonymous: false });
    return list;
  }, [thumbnailUrl, originalUrl]);

  if (candidates.length === 0) return null;
  return <CoverImage key={`${thumbnailUrl}\0${originalUrl ?? ''}`} candidates={candidates} />;
};

const noteCoverMediaId = (note: DocumentListItem): string | null =>
  note.summary.kind === 'NOTE' ? note.summary.coverMediaId : null;

const useNoteCoverMediaId = (note: DocumentListItem): string | null => {
  const liveText = useLiveNotePreview(note.spaceId, note.id);
  const liveAssetId = useMemo(
    () => (liveText == null ? undefined : findCoverImage(liveText)?.assetId),
    [liveText],
  );
  const { data: liveAsset } = useQueryAsset(note.spaceId, liveAssetId, PERMANENT_QUERY_CONFIG);
  const storedCover = noteCoverMediaId(note);

  if (liveText != null) {
    if (liveAssetId === undefined) return null;
    if (liveAsset == null) return storedCover;
    return liveAsset.mimeType.startsWith('image/') ? liveAsset.mediaId : null;
  }
  return storedCover;
};

interface NoteItemProps {
  note: DocumentListItem;
  creatorName?: string;
  now: number;
}

const NoteItem: FC<NoteItemProps> = memo(({ note, creatorName, now }) => {
  const intl = useIntl();
  const openPane = useOpenPane();
  const canToggle = !useIsMobileViewport();
  const active = useIsPaneOpen({ type: 'NOTE', spaceId: note.spaceId, documentId: note.id });
  const coverMediaId = useNoteCoverMediaId(note);
  const isArchived = note.archivedAt != null;
  const modified = lastModified(note);
  const timeTooltip = [
    `${intl.formatMessage({ defaultMessage: 'Edited at' })} ${formatIntlDateTime(intl, modified)}`,
    `${intl.formatMessage({ defaultMessage: 'Created at' })} ${formatIntlDateTime(intl, note.created)}`,
    note.archivedAt != null
      ? `${intl.formatMessage({ defaultMessage: 'Archived' })} ${formatIntlDateTime(intl, note.archivedAt)}`
      : null,
    creatorName != null
      ? intl.formatMessage({ defaultMessage: 'Created by {name}' }, { name: creatorName })
      : null,
  ]
    .filter((line): line is string => line != null)
    .join('\n');
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() =>
        openPane({ type: 'NOTE', spaceId: note.spaceId, documentId: note.id }, 'auto', {
          toggle: canToggle,
        })
      }
      className={clsx(
        'group relative flex w-full cursor-pointer flex-col gap-2 overflow-hidden rounded border px-3 py-2.5 text-left transition-colors',
        active
          ? 'bg-surface-interactive-active border-border-strong'
          : 'bg-surface-default border-border-default hover:bg-surface-interactive-hover',
      )}
    >
      {coverMediaId != null && <NoteCardCover mediaId={coverMediaId} />}
      <div className="relative flex w-full items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <span
            className={clsx(
              'min-w-0 truncate text-sm font-semibold',
              (isArchived || note.title === '') && 'text-text-secondary',
            )}
          >
            <NoteTitle title={note.title} />
          </span>
          {isArchived && (
            <Badge className="shrink-0" icon={<Icon icon={Archive} />}>
              <FormattedMessage defaultMessage="Archived" />
            </Badge>
          )}
        </div>
        <time
          dateTime={modified}
          title={timeTooltip}
          className={clsx(
            'shrink-0 text-xs whitespace-nowrap tabular-nums',
            coverMediaId != null ? 'text-text-primary/75' : 'text-text-muted',
          )}
        >
          <FormattedMessage
            defaultMessage="Edited {time}"
            values={{ time: formatRelativeDateTime(intl, modified, now) }}
          />
        </time>
      </div>
      <div className="relative mt-auto flex min-h-5.5 w-full flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <AccessSummary
          spaceId={note.spaceId}
          accessPolicy={note.accessPolicy}
          accessChannelId={note.accessChannelId}
        />
        {note.tags.length > 0 && (
          <div className="flex max-w-full flex-wrap gap-1">
            {note.tags.map((tag) => (
              <Badge key={tag} className="max-w-full">
                <span className="truncate">{tag}</span>
              </Badge>
            ))}
          </div>
        )}
      </div>
    </button>
  );
});
NoteItem.displayName = 'NoteItem';

const NO_NOTES: readonly DocumentListItem[] = [];

export const PaneNotes: FC<{ spaceId: string }> = ({ spaceId }) => {
  const intl = useIntl();
  const { data: documents = NO_NOTES, error, isLoading } = useQueryDocuments(spaceId);
  const notes = useMemo(() => documents.filter(({ kind }) => kind === 'NOTE'), [documents]);
  const { data: currentUser } = useQueryCurrentUser();
  const { data: mySpaceMember } = useMySpaceMember(spaceId);
  const { data: spaceMembers } = useQuerySpaceMembers(spaceId);
  const openPane = useOpenPane();
  const editOpenNote = useSetAtom(editOpenNoteAtom);
  useEffect(preloadPaneNote, []);

  const [query, setQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [includesArchived, setIncludesArchived] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), RELATIVE_TIME_TICK_MS);
    return () => clearInterval(timer);
  }, []);

  const hasArchived = notes.some(({ archivedAt }) => archivedAt != null);
  const tags = useMemo(
    () => collectTags(notes.filter((note) => includesArchived || note.archivedAt == null)),
    [includesArchived, notes],
  );
  // The last note with the selected tag may be gone.
  const tag = selectedTag != null && tags.includes(selectedTag) ? selectedTag : null;
  const shownNotes = useMemo(
    () => filterNotes(notes, { query, tag, includesArchived }),
    [includesArchived, notes, query, tag],
  );

  return (
    <PaneBox
      header={
        <PaneHeaderBox icon={<NotebookText />}>
          <FormattedMessage defaultMessage="Notebook" />
        </PaneHeaderBox>
      }
    >
      <div className="p-pane flex flex-col gap-4">
        {currentUser != null && mySpaceMember != null && isCreating ? (
          <CreateNoteForm
            spaceId={spaceId}
            currentUser={currentUser}
            onCreated={(documentId) => {
              setIsCreating(false);
              openPane({ type: 'NOTE', spaceId, documentId });
              editOpenNote(documentId);
            }}
            onCancel={() => setIsCreating(false)}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {currentUser != null && mySpaceMember != null && (
              <Button small onClick={() => setIsCreating(true)}>
                <Plus />
                <FormattedMessage defaultMessage="New note" />
              </Button>
            )}
            <Button small onClick={() => openPane({ type: 'NOTE_SANDBOX', spaceId })}>
              <MoundShovel />
              <FormattedMessage defaultMessage="Scratchpad" />
            </Button>
          </div>
        )}

        {notes.length > 0 && (
          <div className="flex flex-col gap-2">
            <TextInput
              small
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label={intl.formatMessage({ defaultMessage: 'Search notes' })}
              placeholder={intl.formatMessage({
                defaultMessage: 'Search by title, tag, or keyword…',
              })}
              className="w-full"
            />
            {tags.length > 0 && (
              <div
                role="group"
                aria-label={intl.formatMessage({ defaultMessage: 'Filter by tag' })}
                className="-m-1 flex max-h-24 flex-wrap gap-1 overflow-y-auto p-1"
              >
                <Badge on={tag === null} onClick={() => setSelectedTag(null)} className="px-1.5">
                  <FormattedMessage defaultMessage="All" />
                </Badge>
                {tags.map((option) => (
                  <Badge
                    key={option}
                    on={option === tag}
                    onClick={() => setSelectedTag(option === tag ? null : option)}
                    className="max-w-full px-1.5"
                  >
                    <span className="truncate">{option}</span>
                  </Badge>
                ))}
              </div>
            )}
            {hasArchived && (
              <ChoiceField
                small
                className="self-start select-none"
                label={<FormattedMessage defaultMessage="Show archived" />}
              >
                {(control) => (
                  <input
                    {...control}
                    type="checkbox"
                    checked={includesArchived}
                    onChange={(event) => setIncludesArchived(event.target.checked)}
                  />
                )}
              </ChoiceField>
            )}
          </div>
        )}

        {error != null && (
          <Failed
            code={error.code}
            title={<FormattedMessage defaultMessage="Notes could not be loaded." />}
          />
        )}
        {isLoading ? (
          <Loading />
        ) : shownNotes.length > 0 ? (
          <div className="card-columns grid gap-1.5">
            {shownNotes.map((note) => (
              <NoteItem
                key={note.id}
                note={note}
                creatorName={
                  note.creatorId == null ? undefined : spaceMembers?.[note.creatorId]?.user.nickname
                }
                now={now}
              />
            ))}
          </div>
        ) : (
          error == null && (
            <div className="text-text-muted py-6 text-center text-sm">
              {notes.length === 0 ? (
                <>
                  <FormattedMessage defaultMessage="No notes yet." />
                  <p className="mt-1">
                    <FormattedMessage defaultMessage="Try the scratchpad. Your edits won’t be saved." />
                  </p>
                </>
              ) : (
                <FormattedMessage defaultMessage="No matching notes." />
              )}
            </div>
          )
        )}
      </div>
    </PaneBox>
  );
};

export default PaneNotes;
