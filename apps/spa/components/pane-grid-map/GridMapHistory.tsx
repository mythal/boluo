import type { DocumentMetadata } from '@boluo/api';
import { type FC, useState } from 'react';
import type { ContentStatus } from '../../documents/status';
import type { GridMapSession } from '../../grid-maps/GridMapSessions';
import { DocumentHistory } from '../documents/DocumentHistory';
import { NameVersionForm } from '../documents/NameVersionForm';
import { GridMapVersionPreview } from './GridMapVersionPreview';

interface Props {
  document: DocumentMetadata;
  mapKey: string;
  session: GridMapSession;
  status: ContentStatus;
  canEdit: boolean;
  gmMode: boolean;
  onClose: () => void;
}

export const GridMapHistory: FC<Props> = ({
  document,
  mapKey,
  session,
  status,
  canEdit,
  gmMode,
  onClose,
}) => {
  const refDoc = { spaceId: document.spaceId, documentId: document.id };
  const [isRestoring, setIsRestoring] = useState(false);

  return (
    <DocumentHistory
      document={refDoc}
      nameForm={
        canEdit ? <NameVersionForm document={refDoc} flush={() => session.flush()} /> : null
      }
      disabled={isRestoring}
      onClose={onClose}
      renderPreview={(version) => (
        <GridMapVersionPreview
          refDoc={refDoc}
          mapKey={mapKey}
          session={session}
          status={status}
          version={version}
          canEdit={canEdit}
          gmMode={gmMode}
          onRestoringChange={setIsRestoring}
          onRestored={onClose}
        />
      )}
    />
  );
};
