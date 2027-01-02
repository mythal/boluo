import type { DocumentMetadata } from '@boluo/api';
import type { SessionStatus, StopReason } from '@boluo/document-sync';
import {
  type LaserStroke,
  type PeerLaser,
  type ReadonlyGridMapStore,
  encodeLaser,
  gridMapFileName,
  withoutHiddenContent,
  writeGridMapFile,
} from '@boluo/grid-map';
import type { GridMapConflictNotice } from '@boluo/grid-map/content';
import {
  DEFAULT_LAYER_SHIFT,
  GridMapEditor,
  type GridMapEditorHandle,
  type LayerShiftMode,
  type LogActor,
  type PeerCursor,
} from '@boluo/grid-map/editor';
import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import { useQueryDocuments } from '@boluo/hooks/useQueryDocuments';
import FileDown from '@boluo/icons/FileDown';
import History from '@boluo/icons/History';
import Mountain from '@boluo/icons/Mountain';
import PaperPlane from '@boluo/icons/PaperPlane';
import Play from '@boluo/icons/Play';
import Settings from '@boluo/icons/Settings';
import { Button } from '@boluo/ui/Button';
import { Failed } from '@boluo/ui/Failed';
import Icon from '@boluo/ui/Icon';
import { Loading } from '@boluo/ui/Loading';
import clsx from 'clsx';
import { useAtom } from 'jotai';
import { atomWithStorage, createJSONStorage } from 'jotai/utils';
import { type FC, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useEditPermission } from '../../access/useResourceAccess';
import { useAwarenessPublisher } from '../../awareness/hooks';
import type { DocumentRef } from '../../documents/transport';
import { useArchiveDocument } from '../../documents/useArchiveDocument';
import { useDocumentKey } from '../../documents/useDocumentKey';
import { downloadBlob, TWEMOJI_BASE_URL } from '../../grid-maps/download';
import { gridMapSessions } from '../../grid-maps/grid-map-sessions';
import type { GridMapSession } from '../../grid-maps/GridMapSessions';
import { gridMapLaser, useCurrentUserMapColor, useGridMapPeerLasers } from '../../grid-maps/laser';
import { gridMapPointer, useGridMapPeers } from '../../grid-maps/pointer';
import {
  useExistingGridMapSession,
  useGridMapView,
  useGridMapSession,
} from '../../grid-maps/useGridMapSession';
import { useSetBanner } from '../../hooks/useBanner';
import { acceptsEdits, hasContent, type ContentStatus } from '../../documents/status';
import { blockingError } from '../../scopes/queryError';
import { useMapVision } from '../../state/colorVision';
import { CannotSaveNotice } from '../CannotSaveNotice';
import { DocumentSaveStatus } from '../DocumentSaveStatus';
import { EVENT_DRIVEN_QUERY_CONFIG } from '../pane/queryConfig';
import { PaneBox } from '../PaneBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { PaneHeaderMoreButton } from '../PaneHeaderMoreButton';
import { RetryButton } from '../RetryButton';
import { ArchiveMapButton, GridMapHeaderAction, GridMapHeaderMore } from './GridMapHeaderMore';
import { GridMapHistory } from './GridMapHistory';
import { GridMapReplayBar } from './GridMapReplayBar';
import { GridMapSettings } from './GridMapSettings';
import { SendMapToChannelForm } from './SendMapToChannelForm';

const NO_PEERS: readonly PeerCursor[] = [];
const NO_PEER_LASERS: readonly PeerLaser[] = [];

const layerShiftAtom = atomWithStorage<LayerShiftMode>(
  'boluo:grid-map-layer-shift',
  DEFAULT_LAYER_SHIFT,
  createJSONStorage<LayerShiftMode>(() => sessionStorage),
  { getOnInit: true },
);

const MapStopExplanation: FC<{ reason: StopReason }> = ({ reason }) => {
  switch (reason) {
    case 'no-permission':
      return <FormattedMessage defaultMessage="You no longer have access to this map." />;
    case 'not-found':
      return <FormattedMessage defaultMessage="This map no longer exists." />;
    case 'archived':
      return <FormattedMessage defaultMessage="This map was archived." />;
    case 'too-large':
      return <FormattedMessage defaultMessage="The map is too large to save." />;
    case 'invalid':
      return <FormattedMessage defaultMessage="Recent changes could not be saved." />;
    case 'unsupported-format':
      return (
        <FormattedMessage defaultMessage="This map was edited in a newer version of Boluo. Refresh the page to continue." />
      );
    case 'broken-content':
      return (
        <FormattedMessage defaultMessage="Could not read this map. Refresh the page to try again." />
      );
  }
};

const ConflictBanner: FC<{ notice: GridMapConflictNotice; onDismiss: () => void }> = ({
  notice,
  onDismiss,
}) => (
  <button
    type="button"
    onClick={onDismiss}
    className="bg-state-warning-bg text-state-warning-text border-state-warning-border flex cursor-pointer flex-col rounded-md border px-3 py-2 text-left text-xs shadow-md"
  >
    {notice.discardedByRemoteReset && (
      <span>
        <FormattedMessage defaultMessage="Someone else replaced or resized the map, so your unsaved edits were discarded." />
      </span>
    )}
    {notice.droppedPendingResize && (
      <span>
        <FormattedMessage defaultMessage="Someone else resized the map first, so your resize was discarded." />
      </span>
    )}
    {notice.croppedPendingCells > 0 && (
      <span>
        <FormattedMessage
          defaultMessage="{count, plural, one {# unsaved cell was} other {# unsaved cells were}} outside the resized map and dropped."
          values={{ count: notice.croppedPendingCells }}
        />
      </span>
    )}
    {notice.overwrittenCells > 0 && (
      <span>
        <FormattedMessage
          defaultMessage="Your edits replaced {count, plural, one {# cell} other {# cells}} that someone else changed at the same time."
          values={{ count: notice.overwrittenCells }}
        />
      </span>
    )}
  </button>
);

interface GridMapViewProps {
  document: DocumentMetadata;
  mapKey: string;
  session: GridMapSession;
  status: ContentStatus;
  refreshFailed: boolean;
}

const GridMapView: FC<GridMapViewProps> = ({
  document,
  mapKey,
  session,
  status,
  refreshFailed,
}) => {
  const intl = useIntl();
  const { spaceId, id: documentId } = document;
  const canManage =
    useEditPermission({
      spaceId,
      ownerId: document.creatorId,
      accessPolicy: document.accessPolicy,
      accessChannelId: document.accessChannelId,
    }) === true;
  const isArchived = document.archivedAt != null;
  const canEdit = canManage && !isArchived;
  const setArchived = useArchiveDocument(document, session);
  const { map, isLocked, conflict } = useGridMapView(session);
  const store = useMemo(() => gridMapSessions.storeOf(session), [session]);
  const canWrite = canEdit && acceptsEdits(status);

  const { data: currentUser } = useQueryCurrentUser();
  const actor = useMemo<LogActor | undefined>(
    () =>
      currentUser == null
        ? undefined
        : { id: currentUser.id, name: currentUser.nickname || currentUser.username },
    [currentUser],
  );
  const [gmMode, setGmMode] = useState(false);
  const [is3D, setIs3D] = useState(false);
  const [layerShift, setLayerShift] = useAtom(layerShiftAtom);
  const [headerMenu, setHeaderMenu] = useState<'more' | 'send' | null>(null);
  const [isPostingSnapshot, setIsPostingSnapshot] = useState(false);
  const [overlay, setOverlay] = useState<'settings' | 'history' | null>(null);
  const [replayOpen, setReplayOpen] = useState(false);
  const [replayHadUnsaved, setReplayHadUnsaved] = useState(false);
  const [replayStore, setReplayStore] = useState<ReadonlyGridMapStore | null>(null);
  const [isArchiving, setIsArchiving] = useState(false);
  const setBanner = useSetBanner();
  const activeOverlay = overlay === 'history' && !canManage ? null : overlay;
  const isReplaying = replayOpen && canManage && activeOverlay == null;

  // The server may have refused something that is allowed now.
  useEffect(() => session.resume(), [session, canEdit]);

  const readLocalMap = useCallback(() => session.content.map, [session]);
  const dismissConflict = useCallback(() => gridMapSessions.dismissConflict(session), [session]);

  const publishPointer = useAwarenessPublisher(documentId, gridMapPointer);
  const peers = useGridMapPeers(spaceId, documentId);
  const publishLaser = useAwarenessPublisher(documentId, gridMapLaser);
  const handleLaserChange = useCallback(
    (stroke: LaserStroke | null, immediate = false) =>
      publishLaser(stroke == null ? null : encodeLaser(stroke), immediate || stroke?.done === true),
    [publishLaser],
  );
  const peerLasers = useGridMapPeerLasers(spaceId, documentId);
  const laserColor = useCurrentUserMapColor();
  const colorVision = useMapVision();
  const editorRef = useRef<GridMapEditorHandle>(null);

  const openReplay = () => {
    if (isLocked || isPostingSnapshot) return;
    setHeaderMenu(null);
    setOverlay(null);
    publishPointer(null);
    handleLaserChange(null, true);
    setReplayHadUnsaved(session.hasUnsavedEdits);
    setReplayOpen(true);
  };
  const refreshReplayUnsaved = useCallback(() => {
    setReplayHadUnsaved(session.hasUnsavedEdits);
  }, [session]);
  const closeReplay = useCallback(() => {
    setReplayOpen(false);
    setReplayStore(null);
  }, []);

  const handleSetArchived = async (archived: boolean) => {
    if (isLocked) return;
    setIsArchiving(true);
    const outcome = await setArchived(archived);
    setIsArchiving(false);
    if (outcome.kind !== 'failed') return;
    setBanner({
      level: 'ERROR',
      content: archived ? (
        <FormattedMessage defaultMessage="The map could not be archived." />
      ) : (
        <FormattedMessage defaultMessage="The map could not be unarchived." />
      ),
    });
  };

  return (
    <PaneBox
      scroll="children"
      header={
        <PaneHeaderBox
          icon={<Mountain />}
          operators={
            !isReplaying ? (
              <PaneHeaderMoreButton
                on={headerMenu !== null}
                toggle={() => {
                  if (!isPostingSnapshot) {
                    setHeaderMenu(headerMenu === null ? 'more' : null);
                  }
                }}
              />
            ) : null
          }
          subheader={
            <>
              {headerMenu === 'more' && !isReplaying && (
                <GridMapHeaderMore
                  name={document.title}
                  gmMode={gmMode}
                  map={map}
                  readLocalMap={readLocalMap}
                  editorRef={editorRef}
                >
                  {currentUser != null && (
                    <GridMapHeaderAction
                      icon={PaperPlane}
                      label={intl.formatMessage({ defaultMessage: 'Send to channel' })}
                      labelAt="2xl"
                      onClick={() => setHeaderMenu('send')}
                    />
                  )}
                  {canManage && (
                    <GridMapHeaderAction
                      icon={Play}
                      label={intl.formatMessage({ defaultMessage: 'Replay' })}
                      labelAt="2xl"
                      disabled={isLocked}
                      onClick={openReplay}
                    />
                  )}
                  <GridMapHeaderAction
                    icon={Settings}
                    label={
                      canEdit
                        ? intl.formatMessage({ defaultMessage: 'Settings' })
                        : intl.formatMessage({ defaultMessage: 'Details' })
                    }
                    labelAt="5xl"
                    disabled={isLocked}
                    on={activeOverlay === 'settings'}
                    onClick={() => {
                      setHeaderMenu(null);
                      closeReplay();
                      setOverlay(activeOverlay === 'settings' ? null : 'settings');
                    }}
                  />
                  {canManage && (
                    <GridMapHeaderAction
                      icon={History}
                      label={intl.formatMessage({ defaultMessage: 'Version history' })}
                      labelAt="5xl"
                      disabled={isLocked}
                      on={activeOverlay === 'history'}
                      onClick={() => {
                        setHeaderMenu(null);
                        closeReplay();
                        setOverlay(activeOverlay === 'history' ? null : 'history');
                      }}
                    />
                  )}
                  {canManage && (
                    <ArchiveMapButton
                      isArchived={isArchived}
                      isSaving={isArchiving}
                      disabled={isLocked}
                      onToggle={() => void handleSetArchived(!isArchived)}
                    />
                  )}
                </GridMapHeaderMore>
              )}
              {headerMenu === 'send' && !isReplaying && currentUser != null && (
                <SendMapToChannelForm
                  document={document}
                  readLocalMap={readLocalMap}
                  gmMode={gmMode}
                  is3D={is3D}
                  onPostingChange={setIsPostingSnapshot}
                  onClose={() => setHeaderMenu(null)}
                />
              )}
              {status.kind === 'stopped' && (
                <div className="px-pane pb-2">
                  <CannotSaveNotice
                    explanation={
                      <>
                        <MapStopExplanation reason={status.reason} />{' '}
                        {status.hasUnsavedEdits && (
                          <FormattedMessage defaultMessage="Unsaved changes are only kept here—export the map if needed." />
                        )}
                      </>
                    }
                    needsRefresh={status.recovery === 'reload'}
                    onDiscardUnsaved={
                      status.hasUnsavedEdits ? () => gridMapSessions.discard(mapKey) : null
                    }
                  />
                </div>
              )}
            </>
          }
        >
          <span className="truncate">{document.title}</span>
          {(canEdit || status.kind !== 'saved') && (
            <span className="text-text-muted ml-2 text-xs font-normal">
              <DocumentSaveStatus status={status} />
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
      <div className="relative flex h-full min-h-0 w-full flex-col">
        <div className="relative min-h-0 flex-1">
          <div
            inert={activeOverlay != null}
            className={clsx(
              'h-full w-full',
              activeOverlay != null && 'pointer-events-none invisible',
            )}
          >
            <GridMapEditor
              colorVision={colorVision}
              ref={editorRef}
              store={isReplaying && replayStore != null ? replayStore : store}
              readOnly={isReplaying || !canWrite || actor == null}
              canViewGm={canEdit}
              actor={actor}
              onGmModeChange={setGmMode}
              on3DModeChange={setIs3D}
              onHoverChange={isReplaying ? undefined : publishPointer}
              peers={isReplaying ? NO_PEERS : peers}
              laserColor={laserColor}
              onLaserChange={isReplaying ? undefined : handleLaserChange}
              peerLasers={isReplaying ? NO_PEER_LASERS : peerLasers}
              twemojiBaseUrl={TWEMOJI_BASE_URL}
              layerShift={layerShift}
              onLayerShiftChange={setLayerShift}
              overlayClassName="pt-pane-header-fade"
              banner={
                isArchived || conflict != null ? (
                  <div className="flex flex-col gap-1.5">
                    {isArchived && (
                      <div className="bg-surface-unit border-border-subtle flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs shadow-md">
                        <span className="flex-1">
                          <FormattedMessage defaultMessage="This map is archived and cannot be edited." />
                        </span>
                        {canManage && (
                          <Button
                            small
                            disabled={isArchiving || isLocked}
                            onClick={() => void handleSetArchived(false)}
                          >
                            <FormattedMessage defaultMessage="Unarchive" />
                          </Button>
                        )}
                      </div>
                    )}
                    {conflict != null && (
                      <ConflictBanner notice={conflict} onDismiss={dismissConflict} />
                    )}
                  </div>
                ) : null
              }
            />
          </div>
          {activeOverlay === 'settings' && (
            <div className="bg-pane-bg p-pane pt-pane-header-fade absolute inset-0 z-20 overflow-y-auto">
              <GridMapSettings
                document={document}
                canEdit={canEdit}
                onClose={() => setOverlay(null)}
              />
            </div>
          )}
          {activeOverlay === 'history' && (
            <div className="bg-pane-bg p-pane pt-pane-header-fade absolute inset-0 z-20 overflow-y-auto">
              <GridMapHistory
                document={document}
                mapKey={mapKey}
                session={session}
                status={status}
                canEdit={canEdit}
                gmMode={gmMode}
                onClose={() => setOverlay((cur) => (cur === 'history' ? null : cur))}
              />
            </div>
          )}
        </div>
        {isReplaying && (
          <GridMapReplayBar
            refDoc={{ spaceId, documentId }}
            mapName={document.title}
            gmMode={gmMode}
            canViewGm={canEdit}
            hasUnsavedEdits={replayHadUnsaved}
            onReload={refreshReplayUnsaved}
            onStoreReady={setReplayStore}
            onClose={closeReplay}
          />
        )}
      </div>
    </PaneBox>
  );
};

const MapFallback: FC<{ title?: ReactNode; children: ReactNode }> = ({ title, children }) => (
  <PaneBox
    header={
      <PaneHeaderBox icon={<Mountain />}>
        {title ?? <FormattedMessage defaultMessage="Map" />}
      </PaneHeaderBox>
    }
  >
    {children}
  </PaneBox>
);

const GridMapSessionGate: FC<{
  document: DocumentMetadata;
  mapKey: string;
  refreshFailed: boolean;
}> = ({ document, mapKey, refreshFailed }) => {
  const held = useGridMapSession(mapKey);
  const status: SessionStatus | undefined = held?.status;

  if (held == null || status == null || status.kind === 'loading' || status.kind === 'disposed') {
    return (
      <MapFallback title={<span className="truncate">{document.title}</span>}>
        <Loading />
      </MapFallback>
    );
  }
  if (status.kind === 'load-failed') {
    return (
      <MapFallback title={<span className="truncate">{document.title}</span>}>
        <div className="p-pane">
          <Failed
            title={<FormattedMessage defaultMessage="The map could not be loaded." />}
            message={<RetryButton isRetrying={false} onRetry={() => held.session.poke()} />}
          />
        </div>
      </MapFallback>
    );
  }
  if (status.kind === 'cannot-open') {
    return (
      <MapFallback title={<span className="truncate">{document.title}</span>}>
        <div className="p-pane">
          <Failed
            title={<FormattedMessage defaultMessage="The map could not be loaded." />}
            message={<MapStopExplanation reason={status.reason} />}
          />
        </div>
      </MapFallback>
    );
  }
  if (!hasContent(status)) return null;
  return (
    <GridMapView
      document={document}
      mapKey={mapKey}
      session={held.session}
      status={status}
      refreshFailed={refreshFailed}
    />
  );
};

const UnsavedGridMap: FC<{ mapKey: string; children: ReactNode }> = ({ mapKey, children }) => {
  const intl = useIntl();
  const held = useExistingGridMapSession(mapKey);
  if (held == null) return children;
  const { session, status } = held;
  if (!hasContent(status) || !session.hasUnsavedEdits) return children;
  const exportUnsaved = () => {
    const name = intl.formatMessage({ defaultMessage: 'Map' });
    const file = writeGridMapFile({ name, map: withoutHiddenContent(session.content.map) });
    downloadBlob(file, gridMapFileName(name, new Date()));
  };
  return (
    <CannotSaveNotice
      explanation={
        <>
          {status.kind === 'stopped' ? (
            <MapStopExplanation reason={status.reason} />
          ) : (
            <DocumentSaveStatus status={status} />
          )}{' '}
          <FormattedMessage defaultMessage="Unsaved changes are only kept here—export the map if needed." />
        </>
      }
      needsRefresh={status.kind === 'stopped' && status.recovery === 'reload'}
      onDiscardUnsaved={() => gridMapSessions.discard(mapKey)}
      keepCopyButton={
        <Button small onClick={exportUnsaved}>
          <Icon icon={FileDown} />
          <FormattedMessage defaultMessage="Export" />
        </Button>
      }
    />
  );
};

export const PaneGridMap: FC<DocumentRef> = ({ spaceId, documentId }) => {
  const query = useQueryDocuments(spaceId, EVENT_DRIVEN_QUERY_CONFIG);
  const mapKey = useDocumentKey({ spaceId, documentId });
  const loadError = blockingError(query);
  const document = query.data?.find(({ id, kind }) => id === documentId && kind === 'GRID_MAP');

  if (mapKey === null || (query.data == null && loadError == null)) {
    return (
      <MapFallback>
        <Loading />
      </MapFallback>
    );
  }
  if (loadError != null) {
    return (
      <MapFallback>
        <div className="p-pane">
          <UnsavedGridMap key={mapKey} mapKey={mapKey}>
            <Failed
              code={loadError.code}
              title={<FormattedMessage defaultMessage="The map could not be loaded." />}
            />
          </UnsavedGridMap>
        </div>
      </MapFallback>
    );
  }
  if (document == null) {
    return (
      <MapFallback>
        <div className="p-pane">
          <UnsavedGridMap key={mapKey} mapKey={mapKey}>
            <Failed
              title={
                <FormattedMessage defaultMessage="This map does not exist, or you cannot view it." />
              }
            />
          </UnsavedGridMap>
        </div>
      </MapFallback>
    );
  }
  return (
    <GridMapSessionGate
      key={mapKey}
      document={document}
      mapKey={mapKey}
      refreshFailed={query.error != null}
    />
  );
};

export default PaneGridMap;
