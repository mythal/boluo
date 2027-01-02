import type { DocumentVersion } from '@boluo/api';
import { post } from '@boluo/api-browser';
import type { DocumentSnapshot } from '@boluo/document-sync';
import { decodeGridMapBytes, GRID_MAP_DOCUMENT_FORMAT, type GridMap } from '@boluo/grid-map';
import { GridMapPreview } from '@boluo/grid-map/preview';
import { useCurrentUserId } from '@boluo/hooks/useQueryCurrentUser';
import RotateCcw from '@boluo/icons/RotateCcw';
import { explainError } from '@boluo/locale/errors';
import { Failed } from '@boluo/ui/Failed';
import { FieldError } from '@boluo/ui/Field';
import { Loading } from '@boluo/ui/Loading';
import { useAtomValue, useStore } from 'jotai';
import { type FC, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useSWRConfig } from 'swr';
import { formatIntlDateTime } from '../../date';
import type { ContentStatus } from '../../documents/status';
import { type DocumentRef, STALLED_AFTER_MS } from '../../documents/transport';
import { documentVersionsKey, useDocumentVersion } from '../../documents/useDocumentVersions';
import { TWEMOJI_BASE_URL } from '../../grid-maps/download';
import { gridMapSessions } from '../../grid-maps/grid-map-sessions';
import type { GridMapSession } from '../../grid-maps/GridMapSessions';
import { useGridMapView } from '../../grid-maps/useGridMapSession';
import {
  canRestoreGridMapVersion,
  executeGridMapVersionRestore,
  truncateVersionName,
} from '../../grid-maps/restore';
import { useSetBanner } from '../../hooks/useBanner';
import { blockingError } from '../../scopes/queryError';
import { connectionStateAtom } from '../../state/chat.atoms';
import { useMapVision } from '../../state/colorVision';
import { ConfirmButton } from '../documents/ConfirmButton';
import { GridMapSize } from './GridMapSize';

const readGridMap = ({ format, state }: DocumentSnapshot): GridMap | null => {
  if (format !== GRID_MAP_DOCUMENT_FORMAT) return null;
  try {
    return decodeGridMapBytes(state);
  } catch {
    return null;
  }
};

interface Props {
  refDoc: DocumentRef;
  mapKey: string;
  session: GridMapSession;
  status: ContentStatus;
  version: DocumentVersion;
  canEdit: boolean;
  gmMode: boolean;
  onRestoringChange?: (restoring: boolean) => void;
  onRestored: () => void;
}

export const GridMapVersionPreview: FC<Props> = ({
  refDoc,
  mapKey,
  session,
  status,
  version,
  canEdit,
  gmMode,
  onRestoringChange,
  onRestored,
}) => {
  const intl = useIntl();
  const vision = useMapVision();
  const setBanner = useSetBanner();
  const { mutate } = useSWRConfig();
  const userId = useCurrentUserId();
  const jotaiStore = useStore();
  const connectionState = useAtomValue(connectionStateAtom);
  const { isLocked } = useGridMapView(session);
  const query = useDocumentVersion(refDoc, version.seq, readGridMap);
  const error = blockingError(query);
  const map = query.data;

  const [isRestoring, setIsRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const title = version.name ?? formatIntlDateTime(intl, version.created);
  const isConnected = connectionState.type === 'CONNECTED';
  const canRestore =
    canEdit && !isRestoring && canRestoreGridMapVersion(status, connectionState.type, isLocked);

  const handleRestore = async () => {
    const latestConnection = jotaiStore.get(connectionStateAtom).type;
    if (
      !canEdit ||
      isRestoring ||
      !canRestoreGridMapVersion(status, latestConnection, session.content.isLocked)
    ) {
      return;
    }
    setIsRestoring(true);
    onRestoringChange?.(true);
    setRestoreError(null);
    const rawBackupName = intl.formatMessage(
      { defaultMessage: 'Before restoring {version}' },
      { version: title },
    );
    const backupName =
      truncateVersionName(rawBackupName) || intl.formatMessage({ defaultMessage: 'Backup' });
    const result = await executeGridMapVersionRestore({
      session,
      sendRestore: (submissionId) =>
        post(
          '/documents/restore_version',
          null,
          {
            spaceId: refDoc.spaceId,
            documentId: refDoc.documentId,
            seq: version.seq,
            submissionId,
            backupName,
          },
          { stalledAfterMs: STALLED_AFTER_MS },
        ),
      discardSession: () => gridMapSessions.discard(mapKey),
      refreshVersions: () => void mutate(documentVersionsKey(refDoc, userId)),
    });
    setIsRestoring(false);
    onRestoringChange?.(false);
    switch (result.kind) {
      case 'restored':
      case 'session-stopped':
        onRestored();
        return;
      case 'locked':
        return;
      case 'reloaded':
        setBanner({
          level: 'WARNING',
          content: (
            <FormattedMessage defaultMessage="The restore result could not be confirmed, so the map was reloaded." />
          ),
        });
        return;
      case 'refused':
        setRestoreError(explainError(intl, result.error));
        return;
      case 'flush-failed':
        setRestoreError(
          intl.formatMessage({ defaultMessage: 'Recent changes could not be saved.' }),
        );
        return;
    }
  };

  if (error != null) {
    return (
      <Failed
        code={error.code}
        title={<FormattedMessage defaultMessage="The version could not be loaded." />}
      />
    );
  }
  if (map === undefined) return <Loading />;
  if (map === null) {
    return (
      <p className="text-text-secondary text-sm">
        <FormattedMessage defaultMessage="This version was created in a newer version of Boluo or could not be read." />
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto min-w-0">
          <h3 className="font-bold wrap-anywhere">{title}</h3>
          <div className="text-text-muted text-xs">
            <GridMapSize map={map} />
          </div>
        </div>
        {canEdit && (
          <ConfirmButton
            disabled={!canRestore}
            isLoading={isRestoring}
            label={
              <>
                <RotateCcw />
                <FormattedMessage defaultMessage="Restore this version" />
              </>
            }
            confirmLabel={<FormattedMessage defaultMessage="Restore" />}
            question={
              <FormattedMessage defaultMessage="Replace the current map with this version? The current map will be saved as a named version first, and local undo history will be cleared." />
            }
            onConfirm={() => void handleRestore()}
          />
        )}
      </div>
      {canEdit && !canRestore && !isRestoring && (
        <p className="text-text-secondary text-xs">
          {!isConnected ? (
            <FormattedMessage defaultMessage="Reconnect before restoring a version." />
          ) : (
            <FormattedMessage defaultMessage="Wait for changes to finish saving before restoring." />
          )}
        </p>
      )}
      {restoreError != null && <FieldError small>{restoreError}</FieldError>}
      <div className="border-border-default bg-surface-canvas h-72 w-full overflow-hidden rounded border sm:h-96">
        <GridMapPreview
          map={map}
          twemojiBaseUrl={TWEMOJI_BASE_URL}
          vision={vision}
          gmMode={gmMode}
        />
      </div>
    </div>
  );
};
