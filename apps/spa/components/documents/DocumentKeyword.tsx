import Mountain from '@boluo/icons/Mountain';
import NotebookText from '@boluo/icons/NotebookText';
import { Popover } from '@boluo/ui/Popover';
import { TextMarker } from '@boluo/ui/chat/TextMarker';
import { usePopover } from '@boluo/ui/hooks/usePopover';
import { safePolygon, useHover, useInteractions } from '@floating-ui/react';
import { type FC, lazy, Suspense, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useIsMobileViewport } from '../../breakpoint';
import { useOpenPane } from '../../hooks/useOpenPane';
import type { KeywordDocument } from '../../documents/keywords';
import { ErrorBoundary } from '../ErrorBoundary';
import { NotePreviewCard } from '../notes/NotePreviewCard';
import { NoteTitle } from '../notes/NoteTitle';

const LazyGridMapPreviewCard = lazy(() => import('./GridMapPreviewCard'));

interface Props {
  spaceId: string;
  keyword: string;
  documents: readonly KeywordDocument[];
}

const HOVER_DELAY = { open: 200, close: 150 };

const GridMapPreviewSkeleton: FC = () => (
  <div className="flex w-68 max-w-[calc(100vw-2.5rem)] flex-col gap-2">
    <div className="bg-surface-muted h-5 w-36 animate-pulse rounded-xs" />
    <div className="bg-surface-muted h-44 w-full animate-pulse rounded" />
  </div>
);

const useHoverPopover = ({
  opensOnHover,
  ...options
}: Pick<Parameters<typeof usePopover>[0], 'open' | 'onOpenChange' | 'role'> & {
  opensOnHover: boolean;
}) => {
  const popover = usePopover({
    ...options,
    opensOnTrigger: false,
    placement: 'top',
    hasArrow: true,
  });
  const hover = useHover(popover.context, {
    enabled: opensOnHover,
    mouseOnly: true,
    move: false,
    delay: HOVER_DELAY,
    handleClose: safePolygon({ requireIntent: false, buffer: 8 }),
  });
  const { getReferenceProps, getFloatingProps } = useInteractions([hover]);
  return {
    popover: { ...popover, floatingProps: getFloatingProps(popover.floatingProps) },
    markerProps: getReferenceProps(popover.triggerProps),
  };
};

const useOpenDocument = (spaceId: string) => {
  const openPane = useOpenPane();
  return (doc: Pick<KeywordDocument, 'id' | 'kind'>, placement: 'auto' | 'floating' = 'auto') =>
    openPane(
      { type: doc.kind === 'GRID_MAP' ? 'GRID_MAP' : 'NOTE', spaceId, documentId: doc.id },
      placement,
    );
};

const SingleDocumentKeyword: FC<{
  spaceId: string;
  keyword: string;
  document: KeywordDocument;
}> = ({ spaceId, keyword, document }) => {
  const intl = useIntl();
  const isMobile = useIsMobileViewport();
  const openDocument = useOpenDocument(spaceId);
  const [open, setOpen] = useState(false);
  const { popover, markerProps } = useHoverPopover({
    open: open && !isMobile,
    onOpenChange: setOpen,
    opensOnHover: !isMobile,
    role: 'tooltip',
  });
  const handleOpen = (placement: 'auto' | 'floating' = 'auto') => {
    setOpen(false);
    openDocument(document, placement);
  };
  return (
    <>
      <TextMarker
        aria-label={
          document.kind === 'GRID_MAP'
            ? intl.formatMessage({ defaultMessage: '{keyword} (map)' }, { keyword })
            : intl.formatMessage({ defaultMessage: '{keyword} (note)' }, { keyword })
        }
        onActivate={() => handleOpen()}
        {...markerProps}
      >
        {keyword}
      </TextMarker>
      <Popover popover={popover} focus="stay" className="w-max max-w-[calc(100vw-1rem)] p-3">
        {document.kind === 'GRID_MAP' ? (
          <ErrorBoundary
            fallback={
              <div className="text-text-muted flex h-44 w-68 items-center justify-center text-xs">
                <FormattedMessage defaultMessage="Preview unavailable" />
              </div>
            }
          >
            <Suspense fallback={<GridMapPreviewSkeleton />}>
              <LazyGridMapPreviewCard
                spaceId={spaceId}
                mapDoc={document}
                onOpen={() => handleOpen()}
                onOpenFloating={() => handleOpen('floating')}
              />
            </Suspense>
          </ErrorBoundary>
        ) : (
          <NotePreviewCard
            spaceId={spaceId}
            note={document}
            onOpen={() => handleOpen()}
            onOpenFloating={() => handleOpen('floating')}
          />
        )}
      </Popover>
    </>
  );
};

const SharedKeyword: FC<Props> = ({ spaceId, keyword, documents }) => {
  const intl = useIntl();
  const isMobile = useIsMobileViewport();
  const openDocument = useOpenDocument(spaceId);
  const [state, setState] = useState<'closed' | 'hovered' | 'pinned'>('closed');
  const { popover, markerProps } = useHoverPopover({
    open: state !== 'closed',
    onOpenChange: (open, reason) =>
      setState(!open ? 'closed' : reason === 'hover' ? 'hovered' : 'pinned'),
    opensOnHover: !isMobile && state !== 'pinned',
  });
  const handleActivate = () => setState(state === 'pinned' ? 'closed' : 'pinned');
  const hasMaps = documents.some((doc) => doc.kind === 'GRID_MAP');
  const hasNotes = documents.some((doc) => doc.kind === 'NOTE');
  const markerLabel = !hasMaps
    ? intl.formatMessage(
        { defaultMessage: '{keyword} ({count, plural, other {# notes}})' },
        { keyword, count: documents.length },
      )
    : !hasNotes
      ? intl.formatMessage(
          { defaultMessage: '{keyword} ({count, plural, other {# maps}})' },
          { keyword, count: documents.length },
        )
      : intl.formatMessage(
          { defaultMessage: '{keyword} ({count, plural, other {# documents}})' },
          { keyword, count: documents.length },
        );
  const popoverLabel = !hasMaps
    ? intl.formatMessage({ defaultMessage: 'Notes about “{keyword}”' }, { keyword })
    : !hasNotes
      ? intl.formatMessage({ defaultMessage: 'Maps about “{keyword}”' }, { keyword })
      : intl.formatMessage({ defaultMessage: 'Documents about “{keyword}”' }, { keyword });
  return (
    <>
      <TextMarker aria-label={markerLabel} onActivate={handleActivate} {...markerProps}>
        {keyword}
      </TextMarker>
      <Popover
        popover={popover}
        focus={state === 'hovered' ? 'stay' : 'first-item'}
        className="max-w-72 p-1"
        aria-label={popoverLabel}
      >
        <div className="flex flex-col">
          {documents.map((document) => (
            <button
              key={document.id}
              type="button"
              onClick={() => {
                setState('closed');
                openDocument(document);
              }}
              className="hover:bg-surface-interactive-hover focus-visible:outline-border-focus flex min-h-8 cursor-pointer items-center gap-2 rounded-xs px-2 py-1 text-left focus-visible:outline-2"
            >
              {document.kind === 'GRID_MAP' ? (
                <Mountain className="text-text-muted shrink-0" />
              ) : (
                <NotebookText className="text-text-muted shrink-0" />
              )}
              <span className="min-w-0 truncate">
                <NoteTitle title={document.title} />
              </span>
            </button>
          ))}
        </div>
      </Popover>
    </>
  );
};

export const DocumentKeyword: FC<Props> = ({ spaceId, keyword, documents }) => {
  const [document, ...others] = documents;
  if (document == null) return keyword;
  return others.length === 0 ? (
    <SingleDocumentKeyword spaceId={spaceId} keyword={keyword} document={document} />
  ) : (
    <SharedKeyword spaceId={spaceId} keyword={keyword} documents={documents} />
  );
};
