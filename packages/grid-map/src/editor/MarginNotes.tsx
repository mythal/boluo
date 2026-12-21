import Edit from '@boluo/icons/Edit';
import X from '@boluo/icons/X';
import Icon from '@boluo/ui/Icon';
import clsx from 'clsx';
import {
  type ComponentProps,
  type FC,
  Fragment,
  type PointerEvent as ReactPointerEvent,
  memo,
  useLayoutEffect,
  useRef,
} from 'react';
import { useIntl } from 'react-intl';
import { type GridKind } from '../geometry';
import { type LayerId, type Point } from '../model';
import { type MapNote, formatNoteMeta, noteInitialText, splitNoteDetail } from '../notes';
import { canvasEventShield, prepareCanvas } from './canvas';
import { CellSwatch } from './CellSwatch';
import { CellTextEditor } from './CellTextEditor';
import { type Size, boundsOfPoints } from './layout';
import {
  type MarginRail,
  NOTE_SLOT_HEIGHT,
  NOTE_SWATCH_SIZE,
  type NoteLeader,
  PILL_SLOT_HEIGHT,
  type RailSide,
  railTransform,
  railId,
  resolveMarginCardRect,
} from './marginLayout';
import { noteMessages } from './messages';
import {
  DraftBadge,
  NoteDetailText,
  NoteIconButton,
  NoteMeta,
  useObservedHeight,
} from './NoteCard';
import { drawNoteLeader } from './render';
import { Tooltip } from './Tooltip';
import { type LiftedNote } from './useMapNotesOverlay';

type NotePresentation = 'note' | 'pill' | 'expanded';

interface MarginNotePlacement {
  readonly grid: GridKind;
  readonly note: MapNote;
  readonly showLayerIcon: boolean;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly twemojiBaseUrl?: string;
}

interface MarginNoteEditorProps extends MarginNotePlacement {
  readonly mirrored: boolean;
  readonly maxHeight: number;
  readonly stale: boolean;
  readonly onHeightChange: (height: number) => void;
  readonly onStopEdit: () => void;
  readonly onHighlightPoints: (points: readonly Point[] | null) => void;
  readonly onEditCellText: (layerId: LayerId, text: string, points: readonly Point[]) => void;
}

export const MarginNoteEditor: FC<MarginNoteEditorProps> = memo(
  ({
    grid,
    note,
    mirrored,
    showLayerIcon,
    left,
    top,
    width,
    maxHeight,
    stale,
    twemojiBaseUrl,
    onHeightChange,
    onStopEdit,
    onHighlightPoints,
    onEditCellText,
  }) => {
    const cardRef = useRef<HTMLDivElement>(null);
    useObservedHeight(cardRef, onHeightChange);

    return (
      <div
        ref={cardRef}
        data-canvas-wheel-ignore
        style={{ position: 'absolute', left, top, width, maxHeight }}
        {...canvasEventShield}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            onStopEdit();
          }
        }}
        className="bg-surface-unit border-border-strong ring-border-strong/20 z-floating pointer-events-auto overflow-x-hidden overflow-y-auto overscroll-contain rounded-md border px-2 py-1.5 shadow-md ring-1"
      >
        <div
          className={clsx(
            'mb-1.5 flex items-start justify-between gap-1.5 text-xs',
            mirrored && 'flex-row-reverse',
          )}
        >
          <CellSwatch
            grid={grid}
            cell={note.cell}
            twemojiBaseUrl={twemojiBaseUrl}
            size={NOTE_SWATCH_SIZE}
            className="mt-0.5"
          />
          <div
            className={clsx(
              'mt-0.5 flex shrink-0 flex-col gap-0.5',
              mirrored ? 'items-start' : 'items-end',
            )}
          >
            <NoteMeta
              grid={grid}
              note={note}
              showLayerIcon={showLayerIcon}
              className="leading-tight"
            />
            {note.layer.kind === 'draft' && <DraftBadge />}
          </div>
        </div>
        <CellTextEditor
          grid={grid}
          points={note.points}
          initialText={noteInitialText(note, grid)}
          stale={stale}
          onHighlightPoints={onHighlightPoints}
          onCommit={(text, targetPoints) => {
            onStopEdit();
            onEditCellText(note.layer.id, text, targetPoints);
          }}
          onCancel={onStopEdit}
        />
      </div>
    );
  },
);
MarginNoteEditor.displayName = 'MarginNoteEditor';

interface MarginNoteCardProps extends MarginNotePlacement {
  readonly side: RailSide;
  readonly presentation: NotePresentation;
  readonly active: boolean;
  readonly readOnly: boolean;
  readonly isTouch: boolean;
  readonly maxBodyHeight?: number;
  readonly onHoverChange: (key: string | null) => void;
  readonly onLocate: (note: MapNote) => void;
  readonly onToggleExpanded: (note: MapNote) => void;
  readonly onStartEdit: (note: MapNote) => void;
}

const MarginNoteCard: FC<MarginNoteCardProps> = memo(
  ({
    grid,
    note,
    side,
    presentation,
    active,
    showLayerIcon,
    readOnly,
    isTouch,
    left,
    top,
    width,
    maxBodyHeight,
    twemojiBaseUrl,
    onHoverChange,
    onLocate,
    onToggleExpanded,
    onStartEdit,
  }) => {
    const intl = useIntl();
    const mirrorLeft = side === 'left' && presentation === 'note';
    const isPill = presentation === 'pill';
    const isExpanded = presentation === 'expanded';
    const unclamped = active || isExpanded;
    const { title, body } = splitNoteDetail(note.text.detail);
    const pointerProps = {
      onPointerEnter: (event: ReactPointerEvent) => {
        if (event.pointerType !== 'touch') onHoverChange(note.key);
      },
      onPointerLeave: (event: ReactPointerEvent) => {
        if (event.pointerType !== 'touch') onHoverChange(null);
      },
      // Other buttons reach the canvas, which pans on middle drag.
      onPointerDown: (event: ReactPointerEvent) => {
        if (event.button === 0) event.stopPropagation();
      },
      onPointerMove: (event: ReactPointerEvent) => event.stopPropagation(),
      onPointerUp: (event: ReactPointerEvent) => {
        if (event.button === 0) event.stopPropagation();
      },
    };

    return (
      <div
        style={{
          position: 'absolute',
          left,
          top,
          width,
          ...(presentation === 'note' && !active
            ? {
                contentVisibility: 'auto' as const,
                containIntrinsicSize: `${width}px ${NOTE_SLOT_HEIGHT}px`,
              }
            : undefined),
        }}
        className={clsx(
          'flex select-none',
          isPill && side === 'right' && 'justify-end',
          // An opened note stays over the rails, which rise to z-20 with an active note.
          isExpanded ? 'z-30' : active && 'z-20',
          isPill && (active ? 'opacity-100' : 'opacity-65'),
        )}
      >
        {isPill ? (
          <Tooltip
            label={title}
            description={body || undefined}
            placement={side === 'left' ? 'right' : 'left'}
          >
            <button
              type="button"
              {...pointerProps}
              onClick={(event) => {
                event.stopPropagation();
                onToggleExpanded(note);
              }}
              className={clsx(
                'bg-surface-unit focus-visible:ring-border-focus pointer-events-none flex cursor-pointer items-center gap-1 rounded-md border py-1 text-xs outline-none group-data-[interactive=true]/rails:pointer-events-auto focus-visible:ring-2',
                side === 'right' ? 'pr-2.5 pl-1.5' : 'pr-1.5 pl-2.5',
                active
                  ? 'border-border-strong ring-border-strong/25 shadow-md ring-1'
                  : 'border-border-default hover:border-border-strong shadow-xs',
              )}
            >
              <CellSwatch
                grid={grid}
                cell={note.cell}
                twemojiBaseUrl={twemojiBaseUrl}
                size={NOTE_SWATCH_SIZE}
              />
              <span className="text-text-secondary truncate text-xs leading-tight font-medium tabular-nums">
                {formatNoteMeta(grid, note)}
              </span>
            </button>
          </Tooltip>
        ) : (
          <div
            {...pointerProps}
            className={clsx(
              'group pointer-events-none relative flex w-full items-start rounded-md border text-xs group-data-[interactive=true]/rails:pointer-events-auto',
              active
                ? 'bg-surface-unit border-border-strong ring-border-strong/20 shadow-md ring-1'
                : isExpanded
                  ? 'bg-surface-unit border-border-subtle hover:border-border-strong shadow-sm'
                  : 'hover:bg-surface-unit hover:border-border-subtle border-transparent bg-transparent',
            )}
          >
            {!active && !isExpanded && (
              <span
                aria-hidden
                className={clsx(
                  'bg-border-strong/45 pointer-events-none absolute inset-y-1.5 w-0.5 rounded-full group-hover:opacity-0',
                  side === 'left' ? 'right-0' : 'left-0',
                )}
              />
            )}
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onLocate(note);
              }}
              onDoubleClick={(event) => {
                event.stopPropagation();
                if (!readOnly) onStartEdit(note);
              }}
              className={clsx(
                'focus-visible:ring-border-focus flex min-w-0 flex-1 cursor-pointer items-start gap-1.5 rounded-md px-2 py-1.5 outline-none focus-visible:ring-2 focus-visible:ring-inset',
                mirrorLeft ? 'flex-row-reverse text-right' : 'text-left',
              )}
            >
              <CellSwatch
                grid={grid}
                cell={note.cell}
                twemojiBaseUrl={twemojiBaseUrl}
                size={NOTE_SWATCH_SIZE}
                className="mt-0.5"
              />
              <div
                data-canvas-wheel-scroll={unclamped ? '' : undefined}
                style={
                  unclamped && maxBodyHeight != null ? { maxHeight: maxBodyHeight } : undefined
                }
                className={clsx(
                  'min-w-0 flex-1',
                  unclamped && 'touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain',
                  unclamped && maxBodyHeight == null && 'max-h-64',
                )}
              >
                <NoteDetailText text={note.text.detail} clamp={!unclamped} />
              </div>
              <div
                className={clsx(
                  'mt-0.5 flex min-w-5 shrink-0 flex-col gap-0.5',
                  mirrorLeft ? 'items-start' : 'items-end',
                )}
              >
                <NoteMeta
                  grid={grid}
                  note={note}
                  showLayerIcon={showLayerIcon}
                  className={clsx(
                    'leading-tight transition-opacity duration-100',
                    (!readOnly || isExpanded) &&
                      (isTouch
                        ? 'opacity-0'
                        : 'group-focus-within:opacity-0 group-hover:opacity-0'),
                  )}
                />
                {note.layer.kind === 'draft' && <DraftBadge />}
              </div>
            </button>
            {(!readOnly || isExpanded) && (
              <div
                className={clsx(
                  'bg-surface-unit/95 absolute top-1 flex items-center gap-0.5 rounded-sm transition-opacity duration-100',
                  mirrorLeft ? 'left-1' : 'right-1',
                  isTouch
                    ? 'pointer-events-none opacity-100 group-data-[interactive=true]/rails:pointer-events-auto'
                    : 'pointer-events-none opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 group-data-[interactive=true]/rails:group-focus-within:pointer-events-auto group-data-[interactive=true]/rails:group-hover:pointer-events-auto',
                )}
              >
                {!readOnly && (
                  <NoteIconButton
                    compact
                    label={intl.formatMessage(noteMessages.editNote)}
                    onClick={(event) => {
                      event.stopPropagation();
                      onStartEdit(note);
                    }}
                  >
                    <Icon icon={Edit} className="h-3 w-3" />
                  </NoteIconButton>
                )}
                {isExpanded && (
                  <NoteIconButton
                    compact
                    label={intl.formatMessage(noteMessages.collapse)}
                    onClick={(event) => {
                      event.stopPropagation();
                      onToggleExpanded(note);
                    }}
                  >
                    <Icon icon={X} className="h-3 w-3" />
                  </NoteIconButton>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  },
);
MarginNoteCard.displayName = 'MarginNoteCard';

interface MarginNotesProps {
  readonly grid: GridKind;
  readonly rails: readonly MarginRail[];
  readonly notesByKey: ReadonlyMap<string, MapNote>;
  readonly activeKeys: ReadonlySet<string>;
  readonly expandedCardKey: string | null;
  readonly editingKey: string | null;
  readonly readOnly: boolean;
  readonly isTouch: boolean;
  readonly twemojiBaseUrl?: string;
  readonly onRailElement: (railId: string, el: HTMLDivElement | null) => void;
  readonly onHoverChange: (key: string | null) => void;
  readonly onLocate: (note: MapNote) => void;
  readonly onToggleExpanded: (note: MapNote) => void;
  readonly onStartEdit: (note: MapNote) => void;
}

export const MarginNotes: FC<MarginNotesProps> = memo(
  ({
    grid,
    rails,
    notesByKey,
    activeKeys,
    expandedCardKey,
    editingKey,
    readOnly,
    isTouch,
    twemojiBaseUrl,
    onRailElement,
    onHoverChange,
    onLocate,
    onToggleExpanded,
    onStartEdit,
  }) => {
    const cardProps = {
      grid,
      readOnly,
      isTouch,
      twemojiBaseUrl,
      onHoverChange,
      onLocate,
      onToggleExpanded,
      onStartEdit,
    } satisfies Partial<ComponentProps<typeof MarginNoteCard>>;
    const pillKeys = new Set(
      rails.flatMap((rail) => (rail.kind === 'pills' ? rail.items.map(({ key }) => key) : [])),
    );

    return (
      <>
        {rails.map((rail) => {
          const overflow = rail.kind === 'pills' ? rail.overflow : null;
          const overflowActive = overflow?.keys.some((key) => activeKeys.has(key)) ?? false;
          const inRail = rail.items.filter(
            (item) => item.key !== editingKey && item.key !== expandedCardKey,
          );
          // A note out of view with a pill for it stays as it is: the pill is what responds.
          const isActive = (key: string) =>
            activeKeys.has(key) && !(rail.kind === 'notes' && pillKeys.has(key));
          const railActive = overflowActive || inRail.some((item) => isActive(item.key));
          // An active note is raised and grows. The pills over its rail must stay within reach.
          const underRaisedNote =
            rail.kind === 'pills' &&
            rails.some(
              (other) =>
                other.kind === 'notes' &&
                other.side === rail.side &&
                other.items.some((item) => activeKeys.has(item.key)),
            );
          const expandedItem =
            rail.kind === 'pills' && expandedCardKey != null && expandedCardKey !== editingKey
              ? rail.items.find((item) => item.key === expandedCardKey)
              : undefined;
          const expandedNote = expandedItem != null ? notesByKey.get(expandedItem.key) : undefined;
          const expandedRect =
            expandedItem != null
              ? resolveMarginCardRect(rail, expandedItem, { expanded: true })
              : null;

          return (
            <Fragment key={railId(rail)}>
              <div
                ref={(node) => onRailElement(railId(rail), node)}
                style={{ transform: railTransform(rail), width: rail.width }}
                className={clsx(
                  'pointer-events-none absolute top-0 left-0 will-change-transform [contain:layout_style]',
                  (railActive || underRaisedNote) && 'z-20',
                )}
              >
                {inRail.map((item) => {
                  const note = notesByKey.get(item.key);
                  if (note == null) return null;
                  return (
                    <MarginNoteCard
                      key={item.key}
                      {...cardProps}
                      note={note}
                      side={rail.side}
                      presentation={rail.kind === 'notes' ? 'note' : 'pill'}
                      active={isActive(item.key)}
                      showLayerIcon={!item.onActiveLayer}
                      left={0}
                      top={item.top}
                      width={rail.width}
                    />
                  );
                })}
                {overflow != null && (
                  <div
                    aria-hidden
                    style={{
                      position: 'absolute',
                      left: 0,
                      top: overflow.top,
                      width: rail.width,
                      height: PILL_SLOT_HEIGHT,
                    }}
                    className={clsx(
                      'pointer-events-none flex select-none',
                      rail.side === 'right' && 'justify-end',
                      overflowActive ? 'opacity-100' : 'opacity-65',
                    )}
                  >
                    <span
                      className={clsx(
                        'border-border-default bg-surface-unit text-text-muted flex h-full items-center justify-center rounded-md border border-dashed text-xs font-medium tabular-nums',
                        rail.side === 'right' ? 'pr-2.5 pl-2' : 'pr-2 pl-2.5',
                      )}
                    >
                      +{overflow.keys.length}
                    </span>
                  </div>
                )}
              </div>
              {expandedNote != null && expandedItem != null && expandedRect != null && (
                <MarginNoteCard
                  key={expandedItem.key}
                  {...cardProps}
                  note={expandedNote}
                  side={rail.side}
                  presentation="expanded"
                  active={activeKeys.has(expandedItem.key)}
                  showLayerIcon={!expandedItem.onActiveLayer}
                  left={expandedRect.x}
                  top={expandedRect.y}
                  width={expandedRect.width}
                  maxBodyHeight={Math.max(
                    64,
                    Math.floor(rail.hudBounds.y + rail.hudBounds.height - expandedRect.y) - 16,
                  )}
                />
              )}
            </Fragment>
          );
        })}
      </>
    );
  },
);
MarginNotes.displayName = 'MarginNotes';

const LEADER_STROKE_MARGIN = 4;

const LeaderCanvas: FC<{ leader: NoteLeader; viewport: Size }> = ({ leader, viewport }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const { starts, elbow, end } = leader;
  const bounds = boundsOfPoints([...starts, elbow ?? end, end]);
  // The card can be far outside the viewport when the map has many notes.
  const left = Math.max(0, Math.floor(bounds.x) - LEADER_STROKE_MARGIN);
  const top = Math.max(0, Math.floor(bounds.y) - LEADER_STROKE_MARGIN);
  const right = Math.min(viewport.width, Math.ceil(bounds.x + bounds.width) + LEADER_STROKE_MARGIN);
  const bottom = Math.min(
    viewport.height,
    Math.ceil(bounds.y + bounds.height) + LEADER_STROKE_MARGIN,
  );
  const width = Math.max(0, right - left);
  const height = Math.max(0, bottom - top);
  useLayoutEffect(() => {
    const ctx = prepareCanvas(ref.current, { width, height });
    if (ctx == null) return;
    ctx.clearRect(0, 0, width, height);
    ctx.translate(-left, -top);
    drawNoteLeader(ctx, leader);
  }, [leader, left, top, width, height]);
  return <canvas ref={ref} className="absolute" style={{ left, top }} />;
};

interface LiftedMarginNotesProps {
  readonly grid: GridKind;
  readonly notes: readonly LiftedNote[];
  readonly viewport: Size;
  readonly twemojiBaseUrl?: string;
}

const ignore = () => {};

/**
 * Copies of the hovered cell's cards, with their leaders, above the panels that may cover the rails.
 * The originals stay mounted so that they keep their focus.
 */
export const LiftedMarginNotes: FC<LiftedMarginNotesProps> = memo(
  ({ grid, notes, viewport, twemojiBaseUrl }) => {
    return (
      <div inert className="pointer-events-none absolute inset-0 z-10">
        {notes.map(
          ({ note, leader }) =>
            leader != null && <LeaderCanvas key={note.key} leader={leader} viewport={viewport} />,
        )}
        {notes.map(({ note, side, showLayerIcon, rect }) => (
          <MarginNoteCard
            key={note.key}
            grid={grid}
            note={note}
            side={side}
            presentation="note"
            active
            showLayerIcon={showLayerIcon}
            readOnly
            isTouch={false}
            left={rect.x}
            top={rect.y}
            width={rect.width}
            twemojiBaseUrl={twemojiBaseUrl}
            onHoverChange={ignore}
            onLocate={ignore}
            onToggleExpanded={ignore}
            onStartEdit={ignore}
          />
        ))}
      </div>
    );
  },
);
LiftedMarginNotes.displayName = 'LiftedMarginNotes';
