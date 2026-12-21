import {
  FloatingFocusManager,
  useDismiss,
  useFloating,
  useInteractions,
  useRole,
} from '@floating-ui/react';
import Edit from '@boluo/icons/Edit';
import X from '@boluo/icons/X';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import Icon from '@boluo/ui/Icon';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { stopPropagation } from '@boluo/utils/browser';
import { type FC, memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useIntl } from 'react-intl';
import { type GridKind } from '../geometry';
import { type LayerId, type Point } from '../model';
import {
  type MapNote,
  isNoteEditable,
  isNoteTargetStale,
  noteInitialText,
  overlapsNoteTarget,
} from '../notes';
import { CellSwatch } from './CellSwatch';
import { CellTextEditor } from './CellTextEditor';
import { noteMessages, uiMessages } from './messages';
import { DraftBadge, NoteDetailText, NoteIconButton, NoteMeta } from './NoteCard';

interface NotesSheetProps {
  readonly grid: GridKind;
  readonly notes: readonly MapNote[];
  readonly activeLayerId: LayerId | null;
  readonly readOnly: boolean;
  readonly gmMode: boolean;
  readonly twemojiBaseUrl?: string;
  readonly onSelect: (note: MapNote) => void;
  readonly onEditCellText: (layerId: LayerId, text: string, points: readonly Point[]) => void;
  readonly onEditingChange?: (editing: boolean) => void;
  readonly onClose: () => void;
}

interface SheetEditingSession {
  readonly id: number;
  readonly note: MapNote;
}

export const NotesSheet: FC<NotesSheetProps> = memo(
  ({
    grid,
    notes,
    activeLayerId,
    readOnly,
    gmMode,
    twemojiBaseUrl,
    onSelect,
    onEditCellText,
    onEditingChange,
    onClose,
  }) => {
    const intl = useIntl();
    const titleId = useId();
    const [editingSession, setEditingSession] = useState<SheetEditingSession | null>(null);
    const nextSessionIdRef = useRef(0);
    const editingRowRef = useRef<HTMLDivElement>(null);
    const activeSession =
      editingSession != null && isNoteEditable(editingSession.note, readOnly, gmMode)
        ? editingSession
        : null;
    if (editingSession != null && activeSession == null) {
      setEditingSession(null);
    }
    const editingStale = useMemo(
      () => (activeSession != null ? isNoteTargetStale(activeSession.note, notes) : false),
      [activeSession, notes],
    );

    const startEditing = (note: MapNote) => {
      setEditingSession({ id: ++nextSessionIdRef.current, note });
    };
    const stopEditing = () => {
      setEditingSession(null);
    };

    const isEditing = activeSession != null;
    useEffect(() => {
      onEditingChange?.(isEditing);
    }, [isEditing, onEditingChange]);

    const editingSessionId = activeSession?.id ?? null;

    const { refs, context } = useFloating({
      open: true,
      onOpenChange: (next) => {
        if (!next) onClose();
      },
    });
    const { setFloating } = useFloatingSetters(refs);
    const { getFloatingProps } = useInteractions([
      useDismiss(context, { outsidePress: false, escapeKey: activeSession == null }),
      useRole(context, { role: 'dialog' }),
    ]);

    const sorted = useMemo(
      () =>
        [...notes].sort((a, b) => {
          const aActive = activeLayerId == null || a.layer.id === activeLayerId;
          const bActive = activeLayerId == null || b.layer.id === activeLayerId;
          if (aActive !== bActive) return aActive ? -1 : 1;
          return a.center.y - b.center.y;
        }),
      [notes, activeLayerId],
    );

    const matchedEditingKey =
      activeSession == null
        ? null
        : (sorted.find((note) => overlapsNoteTarget(note, activeSession.note))?.key ?? null);
    const editingPinnedTop = activeSession != null && matchedEditingKey == null;

    useLayoutEffect(() => {
      if (editingSessionId != null) {
        editingRowRef.current?.scrollIntoView({ block: 'nearest' });
      }
    }, [editingSessionId, editingPinnedTop]);

    const entries = editingPinnedTop
      ? [
          { kind: 'editing' as const, session: activeSession },
          ...sorted.map((note) => ({ kind: 'note' as const, note })),
        ]
      : sorted.map((note) =>
          activeSession != null && matchedEditingKey === note.key
            ? { kind: 'editing' as const, session: activeSession }
            : { kind: 'note' as const, note },
        );

    const renderEditingRow = (session: SheetEditingSession) => {
      const { note } = session;
      const onActiveLayer = activeLayerId == null || note.layer.id === activeLayerId;
      return (
        <div
          key={`editing:${session.id}`}
          ref={editingRowRef}
          className="flex items-start gap-2 px-2 py-2"
        >
          <CellSwatch
            grid={grid}
            cell={note.cell}
            twemojiBaseUrl={twemojiBaseUrl}
            size={20}
            className="mt-0.5"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="flex items-center justify-end gap-1.5 text-xs">
              {note.layer.kind === 'draft' && <DraftBadge />}
              <NoteMeta grid={grid} note={note} showLayerIcon={!onActiveLayer} />
            </div>
            <CellTextEditor
              grid={grid}
              points={note.points}
              initialText={noteInitialText(note, grid)}
              stale={editingStale}
              onCommit={(text, targetPoints) => {
                stopEditing();
                onEditCellText(note.layer.id, text, targetPoints);
              }}
              onCancel={stopEditing}
            />
          </div>
        </div>
      );
    };

    return (
      <div
        onPointerDown={(event) => {
          event.stopPropagation();
          if (event.target === event.currentTarget) onClose();
        }}
        onPointerMove={stopPropagation}
        onPointerUp={stopPropagation}
        onWheel={stopPropagation}
        onKeyDown={stopPropagation}
        className="bg-surface-backdrop z-sheet pointer-events-auto absolute inset-0 flex flex-col justify-end backdrop-blur-[1px]"
      >
        <FloatingFocusManager context={context} modal={false} returnFocus={false}>
          <div
            ref={setFloating}
            aria-labelledby={titleId}
            aria-modal="true"
            onClick={stopPropagation}
            className="bg-pane-bg border-border-strong animate-pane-pop-in flex max-h-[60%] flex-col rounded-t-xl border-t pb-[env(safe-area-inset-bottom)] shadow-xl focus:outline-none"
            {...getFloatingProps()}
          >
            <div className="border-border-subtle flex shrink-0 items-center justify-between border-b py-1.5 pr-1.5 pl-3">
              <span id={titleId} className="text-text-primary text-sm font-semibold">
                {intl.formatMessage(noteMessages.notes)} ({sorted.length})
              </span>
              <PaneHeaderButton
                size="small"
                aria-label={intl.formatMessage(uiMessages.close)}
                aria-pressed={undefined}
                onClick={onClose}
                className="focus-visible:ring-border-focus focus-visible:ring-2"
              >
                <Icon icon={X} />
              </PaneHeaderButton>
            </div>
            <div className="divide-border-subtle/60 flex-1 divide-y overflow-x-hidden overflow-y-auto overscroll-contain px-2 py-1">
              {entries.map((entry) => {
                if (entry.kind === 'editing') return renderEditingRow(entry.session);
                const { note } = entry;
                const onActiveLayer = activeLayerId == null || note.layer.id === activeLayerId;

                return (
                  <div
                    key={note.key}
                    className="hover:bg-surface-selectable-hover flex items-start gap-1 rounded-md px-2 py-2 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onSelect(note)}
                      className="focus-visible:ring-border-focus flex min-w-0 flex-1 cursor-pointer items-start gap-2 rounded-sm text-left outline-none focus-visible:ring-2"
                    >
                      <CellSwatch
                        grid={grid}
                        cell={note.cell}
                        twemojiBaseUrl={twemojiBaseUrl}
                        size={20}
                        className="mt-0.5"
                      />
                      <div className="min-w-0 flex-1">
                        <NoteDetailText text={note.text.detail} />
                      </div>
                      <div className="mt-0.5 flex shrink-0 flex-col items-end gap-0.5">
                        <NoteMeta
                          grid={grid}
                          note={note}
                          showLayerIcon={!onActiveLayer}
                          className="leading-tight"
                        />
                        {note.layer.kind === 'draft' && <DraftBadge />}
                      </div>
                    </button>
                    {!readOnly && (
                      <NoteIconButton
                        label={intl.formatMessage(noteMessages.editNote)}
                        onClick={() => startEditing(note)}
                        className="mt-0.5"
                      >
                        <Icon icon={Edit} className="h-3.5 w-3.5" />
                      </NoteIconButton>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </FloatingFocusManager>
      </div>
    );
  },
);
NotesSheet.displayName = 'NotesSheet';
