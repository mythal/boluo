import type { GridMapSummary } from '@boluo/api';
import { GridMapPreview } from '@boluo/grid-map/preview';
import { useQueryDocumentPreview } from '@boluo/hooks/useQueryDocumentPreview';
import { useQueryDocuments } from '@boluo/hooks/useQueryDocuments';
import Mountain from '@boluo/icons/Mountain';
import PictureInPicture2 from '@boluo/icons/PictureInPicture2';
import { Button } from '@boluo/ui/Button';
import { type FC, useMemo } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { hasContent } from '../../documents/status';
import { useDocumentKey } from '../../documents/useDocumentKey';
import { TWEMOJI_BASE_URL } from '../../grid-maps/download';
import { readGridMapPreview } from '../../grid-maps/preview';
import {
  useExistingGridMapSession,
  useOptionalGridMapView,
} from '../../grid-maps/useGridMapSession';
import { useIsPaneDocked } from '../../hooks/useOpenPane';
import type { KeywordDocument } from '../../documents/keywords';
import { useMapVision } from '../../state/colorVision';
import { EVENT_DRIVEN_QUERY_CONFIG } from '../pane/queryConfig';
import { GridMapSize } from '../pane-grid-map/GridMapSize';

const PREVIEW_QUERY_CONFIG = {
  keepPreviousData: true,
} as const;

const NEW_MAP_SUMMARY: GridMapSummary = { width: 24, height: 16, grid: 'square' };

interface Props {
  spaceId: string;
  mapDoc: KeywordDocument;
  onOpen: () => void;
  onOpenFloating: () => void;
}

const GridMapPreviewCard: FC<Props> = ({ spaceId, mapDoc, onOpen, onOpenFloating }) => {
  const intl = useIntl();
  const vision = useMapVision();
  const isDocked = useIsPaneDocked({ type: 'GRID_MAP', spaceId, documentId: mapDoc.id });
  const mapKey = useDocumentKey({ spaceId, documentId: mapDoc.id });
  const held = useExistingGridMapSession(mapKey);
  const liveSession = held != null && hasContent(held.status) ? held.session : null;
  const liveView = useOptionalGridMapView(liveSession);
  const liveMap = liveView?.map ?? null;

  const { data: documents } = useQueryDocuments(spaceId, EVENT_DRIVEN_QUERY_CONFIG);
  const summary = useMemo(() => {
    const doc = documents?.find(({ id, kind }) => id === mapDoc.id && kind === 'GRID_MAP');
    return doc?.summary.kind === 'GRID_MAP' ? doc.summary.map : null;
  }, [documents, mapDoc.id]);

  const { data: preview, isLoading: isFetching } = useQueryDocumentPreview(
    spaceId,
    mapDoc.id,
    liveMap === null,
    PREVIEW_QUERY_CONFIG,
  );

  const remoteMap = useMemo(
    () => (liveMap == null ? readGridMapPreview(preview, summary ?? NEW_MAP_SUMMARY) : null),
    [liveMap, preview, summary],
  );

  const map = liveMap ?? remoteMap;
  const isLoading = liveMap === null && map === null && isFetching;
  const openFloatLabel = intl.formatMessage({ defaultMessage: 'Open in floating window' });

  return (
    <div className="text-text-primary flex w-68 max-w-[calc(100vw-2.5rem)] flex-col gap-2">
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={onOpen}
          className="focus-visible:outline-border-focus group flex min-w-0 cursor-pointer items-center gap-1.5 rounded-xs pt-0.5 text-left font-bold hover:underline focus-visible:outline-2"
        >
          <Mountain className="text-text-muted group-hover:text-text-primary shrink-0" />
          <span className="min-w-0 wrap-break-word">{mapDoc.title}</span>
        </button>
        {!isDocked && (
          <Button
            small
            aria-label={openFloatLabel}
            title={openFloatLabel}
            onClick={onOpenFloating}
            className="shrink-0 px-2"
          >
            <PictureInPicture2 />
          </Button>
        )}
      </div>
      <div className="border-border-default bg-surface-canvas relative h-44 w-full overflow-hidden rounded border">
        {map != null ? (
          <GridMapPreview
            map={map}
            twemojiBaseUrl={TWEMOJI_BASE_URL}
            vision={vision}
            gmMode={false}
          />
        ) : isLoading ? (
          <div className="bg-surface-muted h-full w-full animate-pulse" />
        ) : (
          <div className="text-text-muted flex h-full w-full items-center justify-center gap-1.5 text-xs">
            <Mountain className="h-4 w-4" />
            <FormattedMessage defaultMessage="Preview unavailable" />
          </div>
        )}
      </div>
      {map != null && (
        <div className="text-text-muted text-xs">
          <GridMapSize map={map} />
        </div>
      )}
    </div>
  );
};

export default GridMapPreviewCard;
