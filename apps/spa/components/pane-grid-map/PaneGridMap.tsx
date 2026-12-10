import type { Entry } from '@boluo/api';
import { post } from '@boluo/api-browser';
import { type AutosaveStatus, type Saved } from '@boluo/grid-map';
import { GridMapEditor } from '@boluo/grid-map/editor';
import { matchesEntryComponentQueries } from '@boluo/hooks/entryQueryKeys';
import { useQueryEntry } from '@boluo/hooks/useQueryEntry';
import Mountain from '@boluo/icons/Mountain';
import Trash from '@boluo/icons/Trash';
import { Failed } from '@boluo/ui/Failed';
import { Loading } from '@boluo/ui/Loading';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { useAtom } from 'jotai';
import { atomWithStorage, createJSONStorage } from 'jotai/utils';
import { type FC, useEffect, useMemo, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { useSWRConfig } from 'swr';
import { useGridMapAccess } from '../../grid-maps/access';
import { GRID_MAP_COMPONENT_TYPE, readGridMap } from '../../grid-maps/payload';
import { type PointerState, gridMapPointer, useGridMapPeers } from '../../grid-maps/pointer';
import { blockingError } from '../../grid-maps/queryError';
import { useGridMapAutosave } from '../../grid-maps/useGridMapAutosave';
import { usePublishAwareness } from '../../awareness/hooks';
import { usePaneClose } from '../../hooks/usePaneClose';
import { PaneBox } from '../PaneBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { ExperimentalNotice } from '../pane-grid-maps/ExperimentalNotice';

const MAP_PANE_SIZE_LEVEL = 1;

const TWEMOJI_BASE_URL = 'https://cdn.jsdelivr.net/gh/jdecked/twemoji@v17.0.2/assets/svg/';

const noticeDismissedAtom = atomWithStorage(
  'boluo:grid-map-experimental-notice-dismissed',
  false,
  createJSONStorage<boolean>(() => sessionStorage),
  { getOnInit: true },
);

interface Props {
  spaceId: string;
  scopeId: string;
  entryId: string;
}

const SaveStatusText: FC<{ status: AutosaveStatus }> = ({ status }) => {
  switch (status) {
    case 'saved':
      return <FormattedMessage defaultMessage="Saved" />;
    case 'saving':
      return <FormattedMessage defaultMessage="Saving…" />;
    case 'retrying':
      return (
        <span className="text-state-danger-text">
          <FormattedMessage defaultMessage="Could not save. Retrying…" />
        </span>
      );
    case 'stopped':
      return (
        <span className="text-state-danger-text">
          <FormattedMessage defaultMessage="Could not save." />
        </span>
      );
    case 'too-large':
      return (
        <span className="text-state-danger-text">
          <FormattedMessage defaultMessage="The map is too large to save." />
        </span>
      );
  }
};

const DeleteButton: FC<{ entry: Entry; spaceId: string }> = ({ entry, spaceId }) => {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { mutate } = useSWRConfig();
  const closePane = usePaneClose();
  useEffect(() => {
    if (!confirming) return;
    const timer = window.setTimeout(() => setConfirming(false), 5000);
    return () => window.clearTimeout(timer);
  }, [confirming]);
  const remove = async () => {
    setDeleting(true);
    const result = await post('/entries/delete', null, {
      spaceId,
      scopeId: entry.scopeId,
      entryId: entry.id,
      expectedMetadataVersion: entry.metadataVersion,
      messageId: null,
    });
    setDeleting(false);
    if (!result.isOk) return;
    void mutate(matchesEntryComponentQueries(spaceId, entry.scopeId));
    closePane();
  };
  return (
    <PaneHeaderButton
      icon={<Trash />}
      isLoading={deleting}
      onClick={() => (confirming ? void remove() : setConfirming(true))}
    >
      {confirming && <FormattedMessage defaultMessage="Delete this map?" />}
    </PaneHeaderButton>
  );
};

interface GridMapViewProps {
  spaceId: string;
  entry: Entry;
  saved: Saved;
  canEdit: boolean;
  refreshFailed: boolean;
}

const GridMapView: FC<GridMapViewProps> = ({ spaceId, entry, saved, canEdit, refreshFailed }) => {
  const { map, onCommand, status, overwritten, dismissOverwritten } = useGridMapAutosave(
    { spaceId, scopeId: entry.scopeId, entryId: entry.id },
    saved,
  );
  const [noticeDismissed, setNoticeDismissed] = useAtom(noticeDismissedAtom);
  const [pointer, setPointer] = useState<PointerState | null>(null);
  usePublishAwareness(entry.id, gridMapPointer, pointer);
  const peers = useGridMapPeers(spaceId, entry.id);
  return (
    <PaneBox
      initSizeLevel={MAP_PANE_SIZE_LEVEL}
      scroll="children"
      header={
        <PaneHeaderBox
          icon={<Mountain />}
          operators={canEdit && <DeleteButton entry={entry} spaceId={spaceId} />}
        >
          <span className="truncate">{entry.displayName}</span>
          {canEdit && (
            <span className="text-text-muted ml-2 text-xs font-normal">
              <SaveStatusText status={status} />
            </span>
          )}
          {refreshFailed && (
            <span className="text-state-danger-text ml-2 text-xs font-normal">
              <FormattedMessage defaultMessage="Could not refresh." />
            </span>
          )}
        </PaneHeaderBox>
      }
    >
      <GridMapEditor
        map={map}
        readOnly={!canEdit}
        onCommand={onCommand}
        onHoverChange={setPointer}
        peers={peers}
        twemojiBaseUrl={TWEMOJI_BASE_URL}
        overlayClassName="pt-pane-header-fade"
        banner={
          !noticeDismissed || overwritten > 0 ? (
            <div className="flex flex-col gap-1.5">
              {!noticeDismissed && (
                <ExperimentalNotice onDismiss={() => setNoticeDismissed(true)} />
              )}
              {overwritten > 0 && (
                <button
                  type="button"
                  onClick={dismissOverwritten}
                  className="bg-state-warning-bg text-state-warning-text border-state-warning-border cursor-pointer rounded-sm border px-3 py-2 text-left text-xs"
                >
                  <FormattedMessage
                    defaultMessage="Your edits replaced {count, plural, one {# cell} other {# cells}} that someone else changed at the same time."
                    values={{ count: overwritten }}
                  />
                </button>
              )}
            </div>
          ) : null
        }
      />
    </PaneBox>
  );
};

export const PaneGridMap: FC<Props> = ({ spaceId, scopeId, entryId }) => {
  const entryQuery = useQueryEntry(spaceId, scopeId, entryId);
  const entry = entryQuery.data;
  const accessState = useGridMapAccess(spaceId);
  const component = entry?.components[GRID_MAP_COMPONENT_TYPE];
  const read = useMemo(() => (component == null ? null : readGridMap(component)), [component]);
  const loadError =
    blockingError(entryQuery) ?? (accessState.status === 'error' ? accessState.error : null);

  if (loadError != null) {
    return (
      <PaneBox
        initSizeLevel={MAP_PANE_SIZE_LEVEL}
        header={
          <PaneHeaderBox icon={<Mountain />}>
            <FormattedMessage defaultMessage="Map" />
          </PaneHeaderBox>
        }
      >
        <div className="p-pane">
          <Failed
            code={loadError.code}
            title={<FormattedMessage defaultMessage="The map could not be loaded." />}
          />
        </div>
      </PaneBox>
    );
  }
  if (entry == null || accessState.status !== 'ready') {
    return (
      <PaneBox
        initSizeLevel={MAP_PANE_SIZE_LEVEL}
        header={
          <PaneHeaderBox icon={<Mountain />}>
            <FormattedMessage defaultMessage="Map" />
          </PaneHeaderBox>
        }
      >
        <Loading />
      </PaneBox>
    );
  }
  if (read == null || !read.isOk) {
    return (
      <PaneBox
        initSizeLevel={MAP_PANE_SIZE_LEVEL}
        header={<PaneHeaderBox icon={<Mountain />}>{entry.displayName}</PaneHeaderBox>}
      >
        <div className="p-pane">
          <Failed
            title={<FormattedMessage defaultMessage="The map data is damaged." />}
            message={read?.err}
          />
        </div>
      </PaneBox>
    );
  }
  return (
    <GridMapView
      spaceId={spaceId}
      entry={entry}
      saved={read.some}
      canEdit={accessState.access.canEditScope(scopeId)}
      refreshFailed={entryQuery.error != null}
    />
  );
};

export default PaneGridMap;
