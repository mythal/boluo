import { useMapVision } from '../../state/colorVision';
import type { Entry } from '@boluo/api';
import { type AutosaveStatus, type Saved, type LaserStroke, encodeLaser } from '@boluo/grid-map';
import {
  DEFAULT_LAYER_SHIFT,
  GridMapEditor,
  type GridMapEditorHandle,
  type LayerShiftMode,
  type LogActor,
} from '@boluo/grid-map/editor';
import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import { useQueryEntry } from '@boluo/hooks/useQueryEntry';
import Mountain from '@boluo/icons/Mountain';
import { Failed } from '@boluo/ui/Failed';
import { Loading } from '@boluo/ui/Loading';
import { useAtom } from 'jotai';
import { atomWithStorage, createJSONStorage } from 'jotai/utils';
import { type FC, useCallback, useMemo, useRef, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { useSpaceScopeAccess } from '../../scopes/access';
import { GRID_MAP_COMPONENT_TYPE, readGridMap } from '../../grid-maps/payload';
import { gridMapLaser, useCurrentUserMapColor, useGridMapPeerLasers } from '../../grid-maps/laser';
import { gridMapPointer, useGridMapPeers } from '../../grid-maps/pointer';
import { blockingError } from '../../scopes/queryError';
import { useGridMapAutosave } from '../../grid-maps/useGridMapAutosave';
import { useAwarenessPublisher } from '../../awareness/hooks';
import { PaneBox } from '../PaneBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { PaneHeaderMoreButton } from '../PaneHeaderMoreButton';
import { TWEMOJI_BASE_URL } from '../../grid-maps/download';
import { DeleteMapButton, GridMapHeaderMore } from './GridMapHeaderMore';
import { ExperimentalNotice } from '../pane-grid-maps/ExperimentalNotice';

const noticeDismissedAtom = atomWithStorage(
  'boluo:grid-map-experimental-notice-dismissed',
  false,
  createJSONStorage<boolean>(() => sessionStorage),
  { getOnInit: true },
);

const layerShiftAtom = atomWithStorage<LayerShiftMode>(
  'boluo:grid-map-layer-shift',
  DEFAULT_LAYER_SHIFT,
  createJSONStorage<LayerShiftMode>(() => sessionStorage),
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

interface GridMapViewProps {
  spaceId: string;
  entry: Entry;
  saved: Saved;
  canEdit: boolean;
  refreshFailed: boolean;
}

const GridMapView: FC<GridMapViewProps> = ({ spaceId, entry, saved, canEdit, refreshFailed }) => {
  const {
    map,
    onCommand,
    onLog,
    onReplace,
    status,
    overwritten,
    dismissOverwritten,
    readLocalMap,
  } = useGridMapAutosave({ spaceId, scopeId: entry.scopeId, entryId: entry.id }, saved);
  const { data: currentUser } = useQueryCurrentUser();
  const actor = useMemo<LogActor | undefined>(
    () =>
      currentUser == null
        ? undefined
        : { id: currentUser.id, name: currentUser.nickname || currentUser.username },
    [currentUser],
  );
  const [gmMode, setGmMode] = useState(false);
  const [noticeDismissed, setNoticeDismissed] = useAtom(noticeDismissedAtom);
  const [layerShift, setLayerShift] = useAtom(layerShiftAtom);
  const [moreOpen, setMoreOpen] = useState(false);
  const publishPointer = useAwarenessPublisher(entry.id, gridMapPointer);
  const peers = useGridMapPeers(spaceId, entry.id);
  const publishLaser = useAwarenessPublisher(entry.id, gridMapLaser);
  const handleLaserChange = useCallback(
    (stroke: LaserStroke | null, immediate = false) =>
      publishLaser(stroke == null ? null : encodeLaser(stroke), immediate || stroke?.done === true),
    [publishLaser],
  );
  const peerLasers = useGridMapPeerLasers(spaceId, entry.id);
  const laserColor = useCurrentUserMapColor();
  const colorVision = useMapVision();
  const editorRef = useRef<GridMapEditorHandle>(null);
  return (
    <PaneBox
      scroll="children"
      header={
        <PaneHeaderBox
          icon={<Mountain />}
          operators={<PaneHeaderMoreButton on={moreOpen} toggle={() => setMoreOpen(!moreOpen)} />}
          subheader={
            moreOpen && (
              <GridMapHeaderMore
                name={entry.displayName}
                gmMode={gmMode}
                map={map}
                readLocalMap={readLocalMap}
                editorRef={editorRef}
              >
                {canEdit && <DeleteMapButton entry={entry} spaceId={spaceId} />}
              </GridMapHeaderMore>
            )
          }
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
        colorVision={colorVision}
        ref={editorRef}
        map={map}
        readOnly={!canEdit || actor == null}
        actor={actor}
        onCommand={onCommand}
        onLog={onLog}
        onReplace={onReplace}
        onGmModeChange={setGmMode}
        onHoverChange={publishPointer}
        peers={peers}
        laserColor={laserColor}
        onLaserChange={handleLaserChange}
        peerLasers={peerLasers}
        twemojiBaseUrl={TWEMOJI_BASE_URL}
        layerShift={layerShift}
        onLayerShiftChange={setLayerShift}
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
  const accessState = useSpaceScopeAccess(spaceId);
  const component = entry?.components[GRID_MAP_COMPONENT_TYPE];
  const read = useMemo(() => (component == null ? null : readGridMap(component)), [component]);
  const loadError =
    blockingError(entryQuery) ?? (accessState.status === 'error' ? accessState.error : null);

  if (loadError != null) {
    return (
      <PaneBox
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
      <PaneBox header={<PaneHeaderBox icon={<Mountain />}>{entry.displayName}</PaneHeaderBox>}>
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
      key={entry.id}
      spaceId={spaceId}
      entry={entry}
      saved={read.some}
      canEdit={accessState.access.canEditScope(scopeId)}
      refreshFailed={entryQuery.error != null}
    />
  );
};

export default PaneGridMap;
