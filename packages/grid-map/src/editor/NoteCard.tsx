import Edit from '@boluo/icons/Edit';
import X from '@boluo/icons/X';
import Icon from '@boluo/ui/Icon';
import clsx from 'clsx';
import {
  type FC,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef,
} from 'react';
import { useIntl } from 'react-intl';
import { formatCoordinate } from '../coordinates';
import { type GridKind } from '../geometry';
import { type LayerId, type Point } from '../model';
import { type MapNote, formatNoteMeta, noteInitialText, splitNoteDetail } from '../notes';
import { canvasEventShield } from './canvas';
import { CellSwatch } from './CellSwatch';
import { CellTextEditor } from './CellTextEditor';
import { layerIconComponent } from './layerIcons';
import { formatLayerName, layerManageMessages, noteMessages, uiMessages } from './messages';

interface NoteDetailTextProps {
  readonly text: string;
  readonly clamp?: boolean;
}

export const NoteDetailText: FC<NoteDetailTextProps> = ({ text, clamp = false }) => {
  const { title, body } = splitNoteDetail(text);
  if (body == null) {
    return (
      <p
        className={clsx(
          'text-text-primary min-w-0 text-sm leading-snug break-words whitespace-pre-wrap',
          clamp && 'line-clamp-3',
        )}
      >
        {title}
      </p>
    );
  }
  return (
    <div className="min-w-0 leading-snug break-words whitespace-pre-wrap">
      {title !== '' && (
        <p className={clsx('text-text-primary text-sm font-medium', clamp && 'truncate')}>
          {title}
        </p>
      )}
      {body !== '' && (
        <p className={clsx('text-text-secondary mt-0.5 text-xs', clamp && 'line-clamp-2')}>
          {body}
        </p>
      )}
    </div>
  );
};

export const DraftBadge: FC = () => {
  const intl = useIntl();
  return (
    <span className="bg-state-warning-bg text-state-warning-text shrink-0 rounded-sm px-1 text-xs leading-4 font-medium">
      {intl.formatMessage(layerManageMessages.kindDraft)}
    </span>
  );
};

interface NoteIconButtonProps {
  readonly label: string;
  readonly compact?: boolean;
  readonly onClick: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  readonly className?: string;
  readonly children: ReactNode;
}

export const NoteIconButton: FC<NoteIconButtonProps> = ({
  label,
  compact = false,
  onClick,
  className,
  children,
}) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    onClick={onClick}
    className={clsx(
      'text-text-secondary hover:bg-surface-selectable-hover hover:text-text-primary focus-visible:ring-border-focus flex shrink-0 cursor-pointer items-center justify-center rounded-sm outline-none focus-visible:ring-2',
      compact ? 'h-5 w-5' : 'h-6 w-6',
      className,
    )}
  >
    {children}
  </button>
);

interface NoteMetaProps {
  readonly grid: GridKind;
  readonly note: MapNote;
  readonly showLayerIcon: boolean;
  readonly className?: string;
}

export const NoteMeta: FC<NoteMetaProps> = ({ grid, note, showLayerIcon, className }) => (
  <span
    className={clsx(
      'text-text-muted flex items-center gap-0.5 text-xs font-medium tabular-nums',
      className,
    )}
  >
    {showLayerIcon && <Icon icon={layerIconComponent(note.layer)} className="h-3 w-3 shrink-0" />}
    {formatNoteMeta(grid, note)}
  </span>
);

export const useObservedHeight = (
  ref: RefObject<HTMLElement | null>,
  onHeightChange: (height: number) => void,
) => {
  useLayoutEffect(() => {
    const el = ref.current;
    if (el == null) return;
    const report = () => {
      const rect = el.getBoundingClientRect();
      if (rect.height > 0) onHeightChange(Math.ceil(rect.height));
    };
    report();
    const observer = new ResizeObserver(report);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, onHeightChange]);
};

interface BottomNoteCardProps {
  readonly grid: GridKind;
  readonly point: Point;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly maxHeight: number;
  readonly notes: readonly MapNote[];
  readonly editingNote: MapNote | null;
  readonly editingStale: boolean;
  readonly readOnly: boolean;
  readonly twemojiBaseUrl?: string;
  readonly onHeightChange: (height: number) => void;
  readonly onHighlightPoints: (points: readonly Point[] | null) => void;
  readonly onStartEdit: (note: MapNote) => void;
  readonly onStopEdit: () => void;
  readonly onEditCellText: (layerId: LayerId, text: string, points: readonly Point[]) => void;
  readonly onClose: () => void;
}

export const BottomNoteCard: FC<BottomNoteCardProps> = ({
  grid,
  point,
  left,
  top,
  width,
  maxHeight,
  notes,
  editingNote,
  editingStale,
  readOnly,
  twemojiBaseUrl,
  onHeightChange,
  onHighlightPoints,
  onStartEdit,
  onStopEdit,
  onEditCellText,
  onClose,
}) => {
  const intl = useIntl();
  const cardRef = useRef<HTMLDivElement>(null);
  useObservedHeight(cardRef, onHeightChange);

  const canEdit = !readOnly;
  const activeEditingNote = canEdit ? editingNote : null;
  const displayNotes =
    activeEditingNote == null
      ? notes
      : notes.some((note) => note.layer.id === activeEditingNote.layer.id)
        ? notes.map((note) =>
            note.layer.id === activeEditingNote.layer.id ? activeEditingNote : note,
          )
        : [activeEditingNote, ...notes];

  if (displayNotes.length === 0) return null;
  const coord = formatCoordinate(grid, point);
  const multiple = displayNotes.length > 1;

  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-label={coord}
      data-canvas-wheel-ignore
      style={{
        position: 'absolute',
        left: Math.round(left),
        top: Math.round(top),
        width: Math.round(width),
        maxHeight,
      }}
      {...canvasEventShield}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape' && !event.nativeEvent.isComposing && activeEditingNote == null) {
          event.preventDefault();
          onClose();
        }
      }}
      className="bg-surface-unit border-border-subtle z-floating pointer-events-auto flex flex-col overflow-x-hidden overflow-y-auto overscroll-contain rounded-md border px-2.5 py-2 text-xs shadow-md"
    >
      <div className="divide-border-default/50 flex flex-col divide-y">
        {displayNotes.map((note, index) => {
          const isEditing = activeEditingNote?.layer.id === note.layer.id;
          return (
            <div key={note.layer.id} className="flex flex-col gap-0.5 py-1 first:pt-0 last:pb-0">
              <div className="flex items-center justify-between gap-2 text-xs leading-tight">
                {multiple ? (
                  <span className="text-text-muted flex min-w-0 items-center gap-1">
                    <Icon icon={layerIconComponent(note.layer)} className="h-3 w-3 shrink-0" />
                    <span className="truncate">{formatLayerName(intl, note.layer.name)}</span>
                    {note.layer.kind === 'draft' && <DraftBadge />}
                  </span>
                ) : (
                  <span className="text-text-muted flex items-center gap-1 font-medium tabular-nums">
                    {coord}
                    {note.layer.kind === 'draft' && <DraftBadge />}
                  </span>
                )}
                <div className="flex shrink-0 items-center gap-0.5">
                  {multiple && index === 0 && (
                    <span className="text-text-muted mr-0.5 font-medium tabular-nums">{coord}</span>
                  )}
                  {canEdit && !isEditing && (
                    <NoteIconButton
                      compact
                      label={intl.formatMessage(noteMessages.editNote)}
                      onClick={() => onStartEdit(note)}
                    >
                      <Icon icon={Edit} className="h-3 w-3" />
                    </NoteIconButton>
                  )}
                  {index === 0 && (
                    <NoteIconButton
                      compact
                      label={intl.formatMessage(uiMessages.close)}
                      onClick={onClose}
                      className="-mr-0.5"
                    >
                      <Icon icon={X} className="h-3 w-3" />
                    </NoteIconButton>
                  )}
                </div>
              </div>
              <div className="flex items-start gap-1.5">
                <CellSwatch
                  grid={grid}
                  cell={note.cell}
                  twemojiBaseUrl={twemojiBaseUrl}
                  size={20}
                  className="mt-0.5"
                />
                {isEditing ? (
                  <CellTextEditor
                    grid={grid}
                    points={note.points}
                    initialText={noteInitialText(note, grid)}
                    stale={editingStale}
                    className="min-w-0 flex-1"
                    onHighlightPoints={onHighlightPoints}
                    onCommit={(text, targetPoints) => {
                      onStopEdit();
                      onEditCellText(note.layer.id, text, targetPoints);
                    }}
                    onCancel={onStopEdit}
                  />
                ) : (
                  <NoteDetailText text={note.text.detail} />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
