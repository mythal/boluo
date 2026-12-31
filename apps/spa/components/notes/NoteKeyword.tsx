import NotebookText from '@boluo/icons/NotebookText';
import { Popover } from '@boluo/ui/Popover';
import { TextMarker } from '@boluo/ui/chat/TextMarker';
import { usePopover } from '@boluo/ui/hooks/usePopover';
import { safePolygon, useHover, useInteractions } from '@floating-ui/react';
import { type FC, useState } from 'react';
import { useIntl } from 'react-intl';
import { useIsMobileViewport } from '../../breakpoint';
import { useOpenPane } from '../../hooks/useOpenPane';
import type { KeywordNote } from '../../notes/keywords';
import { NotePreviewCard } from './NotePreviewCard';
import { NoteTitle } from './NoteTitle';

interface Props {
  spaceId: string;
  keyword: string;
  notes: readonly KeywordNote[];
}

const HOVER_DELAY = { open: 200, close: 150 };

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

const useOpenNote = (spaceId: string) => {
  const openPane = useOpenPane();
  return (documentId: string, placement: 'auto' | 'floating' = 'auto') =>
    openPane({ type: 'NOTE', spaceId, documentId }, placement);
};

const SingleNoteKeyword: FC<{ spaceId: string; keyword: string; note: KeywordNote }> = ({
  spaceId,
  keyword,
  note,
}) => {
  const intl = useIntl();
  const isMobile = useIsMobileViewport();
  const openNote = useOpenNote(spaceId);
  const [open, setOpen] = useState(false);
  const { popover, markerProps } = useHoverPopover({
    open: open && !isMobile,
    onOpenChange: setOpen,
    opensOnHover: !isMobile,
    role: 'tooltip',
  });
  const handleOpen = (placement: 'auto' | 'floating' = 'auto') => {
    setOpen(false);
    openNote(note.id, placement);
  };
  return (
    <>
      <TextMarker
        aria-label={intl.formatMessage({ defaultMessage: '{keyword} (note)' }, { keyword })}
        onActivate={() => handleOpen()}
        {...markerProps}
      >
        {keyword}
      </TextMarker>
      <Popover popover={popover} focus="stay" className="w-max max-w-[calc(100vw-1rem)] p-3">
        <NotePreviewCard
          spaceId={spaceId}
          note={note}
          onOpen={() => handleOpen()}
          onOpenFloating={() => handleOpen('floating')}
        />
      </Popover>
    </>
  );
};

const SharedKeyword: FC<Props> = ({ spaceId, keyword, notes }) => {
  const intl = useIntl();
  const isMobile = useIsMobileViewport();
  const openNote = useOpenNote(spaceId);
  const [state, setState] = useState<'closed' | 'hovered' | 'pinned'>('closed');
  const { popover, markerProps } = useHoverPopover({
    open: state !== 'closed',
    onOpenChange: (open, reason) =>
      setState(!open ? 'closed' : reason === 'hover' ? 'hovered' : 'pinned'),
    opensOnHover: !isMobile && state !== 'pinned',
  });
  const handleActivate = () => setState(state === 'pinned' ? 'closed' : 'pinned');
  return (
    <>
      <TextMarker
        aria-label={intl.formatMessage(
          { defaultMessage: '{keyword} ({count, plural, other {# notes}})' },
          { keyword, count: notes.length },
        )}
        onActivate={handleActivate}
        {...markerProps}
      >
        {keyword}
      </TextMarker>
      <Popover
        popover={popover}
        focus={state === 'hovered' ? 'stay' : 'first-item'}
        className="max-w-72 p-1"
        aria-label={intl.formatMessage({ defaultMessage: 'Notes about “{keyword}”' }, { keyword })}
      >
        <div className="flex flex-col">
          {notes.map((note) => (
            <button
              key={note.id}
              type="button"
              onClick={() => {
                setState('closed');
                openNote(note.id);
              }}
              className="hover:bg-surface-interactive-hover focus-visible:outline-border-focus flex min-h-8 cursor-pointer items-center gap-2 rounded-xs px-2 py-1 text-left focus-visible:outline-2"
            >
              <NotebookText className="text-text-muted shrink-0" />
              <span className="min-w-0 truncate">
                <NoteTitle title={note.title} />
              </span>
            </button>
          ))}
        </div>
      </Popover>
    </>
  );
};

export const NoteKeyword: FC<Props> = ({ spaceId, keyword, notes }) => {
  const [note, ...others] = notes;
  if (note == null) return keyword;
  return others.length === 0 ? (
    <SingleNoteKeyword spaceId={spaceId} keyword={keyword} note={note} />
  ) : (
    <SharedKeyword spaceId={spaceId} keyword={keyword} notes={notes} />
  );
};
