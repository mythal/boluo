import type { DocumentListItem, GridMapSummary } from '@boluo/api';
import type { ReadGridMapFile } from '@boluo/grid-map';
import { GridMapPreview } from '@boluo/grid-map/preview';
import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import { useQueryDocuments } from '@boluo/hooks/useQueryDocuments';
import { useQueryDocumentThumbnail } from '@boluo/hooks/useQueryDocumentThumbnail';
import { useMySpaceMember } from '@boluo/hooks/useQueryMySpaceMember';
import Archive from '@boluo/icons/Archive';
import MoundShovel from '@boluo/icons/MoundShovel';
import Mountain from '@boluo/icons/Mountain';
import Plus from '@boluo/icons/Plus';
import { Badge } from '@boluo/ui/Badge';
import { Button } from '@boluo/ui/Button';
import { Failed } from '@boluo/ui/Failed';
import Icon from '@boluo/ui/Icon';
import { Loading } from '@boluo/ui/Loading';
import clsx from 'clsx';
import { type FC, memo, useMemo, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useIsMobileViewport } from '../../breakpoint';
import { collectTags, matchesDocumentFilter } from '../../documents/filter';
import { TWEMOJI_BASE_URL } from '../../grid-maps/download';
import { unusedName } from '../../grid-maps/names';
import { readGridMapPreview } from '../../grid-maps/preview';
import { useHasBeenOnScreen } from '../../hooks/useHasBeenOnScreen';
import { useNowEveryMinute } from '../../hooks/useNowEveryMinute';
import { useIsPaneOpen, useOpenPane } from '../../hooks/useOpenPane';
import { useMapVision } from '../../state/colorVision';
import { AccessSummary } from '../access/AccessFields';
import { DocumentEditedTime } from '../DocumentEditedTime';
import { DocumentListFilter } from '../documents/DocumentListFilter';
import { PERMANENT_QUERY_CONFIG } from '../pane/queryConfig';
import { PaneBox } from '../PaneBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { CreateGridMapForm } from './CreateGridMapForm';
import { ImportGridMapButton } from './ImportGridMapButton';

interface Props {
  spaceId: string;
}

const NO_DOCUMENTS: readonly DocumentListItem[] = [];

const THUMBNAIL_QUERY_CONFIG = {
  ...PERMANENT_QUERY_CONFIG,
  keepPreviousData: true,
} as const;

interface CardPreviewProps {
  document: DocumentListItem;
  summary: GridMapSummary;
  enabled: boolean;
}

const GridMapCardPreview: FC<CardPreviewProps> = ({
  document,
  summary: { width, height, grid },
  enabled,
}) => {
  const vision = useMapVision();
  const {
    data: preview,
    error,
    isLoading,
  } = useQueryDocumentThumbnail(
    document.spaceId,
    document.id,
    document.contentModified,
    enabled,
    THUMBNAIL_QUERY_CONFIG,
  );

  const map = useMemo(
    () => readGridMapPreview(preview, { width, height, grid }),
    [grid, height, preview, width],
  );

  if (map != null) {
    return <GridMapPreview map={map} twemojiBaseUrl={TWEMOJI_BASE_URL} vision={vision} />;
  }
  if (preview != null || (error != null && !isLoading)) {
    return (
      <div className="text-text-muted flex h-full w-full items-center justify-center gap-1.5 text-xs">
        <Mountain className="h-4 w-4" />
        <FormattedMessage defaultMessage="Preview unavailable" />
      </div>
    );
  }
  return <div className="bg-surface-muted h-full w-full animate-pulse" />;
};

const GridMapItem: FC<{
  map: DocumentListItem;
  now: number;
}> = memo(({ map, now }) => {
  const intl = useIntl();
  const openPane = useOpenPane();
  const canToggle = !useIsMobileViewport();
  const [ref, hasBeenOnScreen] = useHasBeenOnScreen();
  const active = useIsPaneOpen({ type: 'GRID_MAP', spaceId: map.spaceId, documentId: map.id });
  const summary = map.summary.kind === 'GRID_MAP' ? map.summary.map : null;
  const isArchived = map.archivedAt != null;

  const gridLabel =
    summary == null
      ? null
      : summary.grid === 'square'
        ? `${summary.width}×${summary.height}`
        : `${intl.formatMessage({ defaultMessage: 'Hex' })} · ${summary.width}×${summary.height}`;

  return (
    <button
      ref={ref}
      type="button"
      aria-pressed={active}
      onClick={() =>
        openPane({ type: 'GRID_MAP', spaceId: map.spaceId, documentId: map.id }, 'auto', {
          toggle: canToggle,
        })
      }
      className={clsx(
        'group flex w-full cursor-pointer flex-col overflow-hidden rounded border text-left transition-colors',
        active
          ? 'bg-surface-interactive-active border-border-strong'
          : 'bg-surface-default border-border-default hover:bg-surface-interactive-hover',
      )}
    >
      <div className="border-border-subtle bg-surface-muted relative h-28 w-full overflow-hidden border-b">
        {summary == null ? (
          <div className="text-state-danger-text flex h-full w-full items-center justify-center gap-1.5 text-xs">
            <Mountain className="h-4 w-4" />
            <FormattedMessage defaultMessage="Unreadable" />
          </div>
        ) : (
          <div
            className={clsx(
              'h-full w-full transition-transform duration-200 group-hover:scale-[1.03]',
              isArchived && 'opacity-65',
            )}
          >
            <GridMapCardPreview document={map} summary={summary} enabled={hasBeenOnScreen} />
          </div>
        )}
        {gridLabel != null && (
          <span className="border-border-subtle bg-surface-default/85 text-text-secondary text-2xs pointer-events-none absolute right-2 bottom-2 rounded-xs border px-1.5 py-0.5 font-medium tabular-nums backdrop-blur-[2px]">
            {gridLabel}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 px-3 py-2">
        <div className="flex w-full items-center gap-1.5">
          <span
            className={clsx(
              'min-w-0 flex-1 truncate text-sm font-semibold',
              isArchived && 'text-text-secondary',
            )}
            title={map.title}
          >
            {map.title}
          </span>
          {isArchived && (
            <Badge className="shrink-0" icon={<Icon icon={Archive} />}>
              <FormattedMessage defaultMessage="Archived" />
            </Badge>
          )}
          {active && (
            <span
              aria-hidden
              className="bg-action-toggle-indicator-on shadow-action-toggle-indicator-on/20 inline-block h-2 w-2 shrink-0 rounded-full shadow-[0_0_0_1px]"
            />
          )}
        </div>
        <div className="flex flex-col gap-0.5 text-xs">
          <AccessSummary
            spaceId={map.spaceId}
            accessPolicy={map.accessPolicy}
            accessChannelId={map.accessChannelId}
          />
          <DocumentEditedTime document={map} now={now} className="text-text-muted" />
        </div>
        {map.tags.length > 0 && (
          <div className="mt-1 flex max-w-full flex-wrap gap-1">
            {map.tags.map((tag) => (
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
GridMapItem.displayName = 'GridMapItem';

export const PaneGridMaps: FC<Props> = ({ spaceId }) => {
  const intl = useIntl();
  const { data: documents = NO_DOCUMENTS, error, isLoading } = useQueryDocuments(spaceId);
  const { data: currentUser } = useQueryCurrentUser();
  const { data: mySpaceMember } = useMySpaceMember(spaceId);
  const [query, setQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [includesArchived, setIncludesArchived] = useState(false);
  const [creating, setCreating] = useState<
    { readonly kind: 'new' } | { readonly kind: 'import'; readonly file: ReadGridMapFile } | null
  >(null);
  const now = useNowEveryMinute();
  const openPane = useOpenPane();

  const allMaps = useMemo(
    () =>
      documents
        .filter((doc) => doc.kind === 'GRID_MAP')
        .sort((a, b) => b.created.localeCompare(a.created)),
    [documents],
  );
  const hasArchived = allMaps.some(({ archivedAt }) => archivedAt != null);
  const tags = useMemo(
    () => collectTags(allMaps.filter((map) => includesArchived || map.archivedAt == null)),
    [allMaps, includesArchived],
  );
  const tag = selectedTag != null && tags.includes(selectedTag) ? selectedTag : null;
  const maps = useMemo(
    () => allMaps.filter((map) => matchesDocumentFilter(map, { query, tag, includesArchived })),
    [allMaps, includesArchived, query, tag],
  );

  const canCreate = currentUser != null && mySpaceMember != null;

  const openSandbox = () => openPane({ type: 'GRID_MAP_SANDBOX', spaceId });

  const handleCreated = (documentId: string) => {
    setCreating(null);
    openPane({ type: 'GRID_MAP', spaceId, documentId });
  };

  return (
    <PaneBox
      header={
        <PaneHeaderBox icon={<Mountain />}>
          <FormattedMessage defaultMessage="Atlas" />
        </PaneHeaderBox>
      }
    >
      <div className="p-pane flex flex-col gap-4">
        {canCreate && creating != null ? (
          <CreateGridMapForm
            spaceId={spaceId}
            imported={creating.kind === 'import' ? creating.file : undefined}
            onCreated={handleCreated}
            onCancel={() => setCreating(null)}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {canCreate && (
              <>
                <Button small onClick={() => setCreating({ kind: 'new' })}>
                  <Plus />
                  <FormattedMessage defaultMessage="New map" />
                </Button>
                <ImportGridMapButton
                  onRead={(file) => {
                    const name = unusedName(
                      file.name,
                      allMaps.map((map) => map.title),
                    );
                    setCreating({ kind: 'import', file: { ...file, name } });
                  }}
                />
              </>
            )}
            <Button small onClick={openSandbox}>
              <MoundShovel />
              <FormattedMessage defaultMessage="Sandbox" />
            </Button>
          </div>
        )}
        {allMaps.length > 0 && (
          <DocumentListFilter
            query={query}
            onQueryChange={setQuery}
            searchLabel={intl.formatMessage({ defaultMessage: 'Search maps' })}
            tags={tags}
            selectedTag={tag}
            onSelectTag={setSelectedTag}
            hasArchived={hasArchived}
            includesArchived={includesArchived}
            onIncludesArchivedChange={setIncludesArchived}
          />
        )}
        {error != null && (
          <Failed
            code={error.code}
            title={<FormattedMessage defaultMessage="Maps could not be loaded." />}
          />
        )}
        {isLoading ? (
          <Loading />
        ) : maps.length === 0 ? (
          error == null && (
            <div className="text-text-muted py-6 text-center text-sm">
              {allMaps.length === 0 ? (
                <>
                  <FormattedMessage defaultMessage="No maps yet." />
                  <p className="mt-1">
                    <FormattedMessage defaultMessage="Try the sandbox. Your edits won’t be saved." />
                  </p>
                </>
              ) : (
                <FormattedMessage defaultMessage="No matching maps." />
              )}
            </div>
          )
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-3">
            {maps.map((map) => (
              <GridMapItem key={map.id} map={map} now={now} />
            ))}
          </div>
        )}
      </div>
    </PaneBox>
  );
};

export default PaneGridMaps;
