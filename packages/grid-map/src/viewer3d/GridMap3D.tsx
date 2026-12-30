import { useMapDisplay } from '../editor/display';
import ArrowLeft from '@boluo/icons/ArrowLeft';
import Maximize2 from '@boluo/icons/Maximize2';
import RotateCcw from '@boluo/icons/RotateCcw';
import RotateCw from '@boluo/icons/RotateCw';
import X from '@boluo/icons/X';
import ZoomIn from '@boluo/icons/ZoomIn';
import ZoomOut from '@boluo/icons/ZoomOut';
import Icon from '@boluo/ui/Icon';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import clsx from 'clsx';
import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type Ref,
  type RefObject,
} from 'react';
import { useIntl } from 'react-intl';
import { formatCoordinate } from '../coordinates';
import { CellSwatch } from '../editor/CellSwatch';
import { LAYER_ICON_COMPONENTS, resolveLayerIcon } from '../editor/layerIcons';
import type { LaserTracker } from '../editor/laser';
import { formatLaserDistance, formatLayerName, uiMessages } from '../editor/messages';
import { NoteDetailText, NoteIconButton } from '../editor/NoteCard';
import { Card, IconButton, Separator } from '../editor/panels';
import type { PeerCursor } from '../editor/render';
import type { TwemojiCache } from '../editor/twemoji';
import { samePoint } from '../geometry';
import { isInside, type Layer, type Point } from '../model';
import { splitCellText } from '../text';
import { BACKDROP_CSS } from './backdrop';
import { effectiveFocus, project, type Board, type Sheet } from './projection';
import { createLaserLayer } from './laserLayer';
import { createPeerLayer } from './peerLayer';
import { createRenderer } from './renderer';
import type { Hit, LayerCell } from './table';

export interface GridMap3DHandle {
  capture: () => Promise<Blob> | null;
}

interface Props {
  ref?: Ref<GridMap3DHandle>;
  map: Board;
  layers: readonly Layer[];
  gm: boolean;
  emoji: TwemojiCache;
  twemojiBaseUrl: string | undefined;
  laserTracker: LaserTracker;
  peers: readonly PeerCursor[];
  /** Tells the others which cell the pointer is on. */
  onHover: ((cell: Point | null) => void) | undefined;
  mover: PieceMover | undefined;
  pose: RefObject<string | null>;
  focus: string | null;
  onFocus: (layer: string | null) => void;
  onExit: () => void;
  onFail: () => void;
}

export interface PieceMover {
  canMove(layer: string, from: Point, to: Point): boolean;
  move(layer: string, from: Point, to: Point): void;
}

interface HeldGesture {
  from: Hit & LayerCell;
  pointerId: number;
  isDrag: boolean;
  /** Null off the board, and where the map does not take the piece. */
  landing: Point | null;
}

const DRAG_SLOP = 5;
const isWithinSlop = (down: Point, pointer: Point) =>
  Math.hypot(pointer.x - down.x, pointer.y - down.y) <= DRAG_SLOP;

interface Preview {
  layer: string | null;
  requiredCell?: number;
}

function LayerLabel({ sheet, className }: { sheet: Sheet; className?: string }) {
  const intl = useIntl();
  const name = formatLayerName(intl, sheet.name);
  return (
    <span className={clsx('flex min-w-0 items-center gap-1.5', className)}>
      <span className="flex shrink-0" style={{ color: sheet.accent }}>
        <Icon icon={LAYER_ICON_COMPONENTS[resolveLayerIcon(sheet)]} />
      </span>
      <span className="max-w-28 truncate" title={name}>
        {name}
      </span>
    </span>
  );
}

export function GridMap3D({
  ref,
  map,
  layers,
  gm,
  emoji,
  twemojiBaseUrl,
  laserTracker,
  peers,
  onHover,
  mover,
  pose,
  focus: savedFocus,
  onFocus,
  onExit,
  onFail,
}: Props) {
  const intl = useIntl();
  const canvas = useRef<HTMLCanvasElement>(null);
  const laserCanvas = useRef<HTMLCanvasElement>(null);
  const laserLayer = useRef<ReturnType<typeof createLaserLayer> | null>(null);
  const peerCanvas = useRef<HTMLCanvasElement>(null);
  const peerLayer = useRef<ReturnType<typeof createPeerLayer> | null>(null);
  const selection = useRef<SVGPathElement>(null);
  const renderer = useRef<ReturnType<typeof createRenderer> | null>(null);
  const start = useRef<Point | null>(null);
  const [held, setHeld] = useState<HeldGesture | null>(null);
  const version = useSyncExternalStore(emoji.subscribe, emoji.getVersion);
  const display = useMapDisplay();
  const data = useMemo(() => project(map, display.layers(layers), gm), [map, display, layers, gm]);
  useImperativeHandle(
    ref,
    () => ({
      capture: () =>
        renderer.current?.capture(display.isEnabled ? project(map, layers, gm) : undefined) ?? null,
    }),
    [display, map, layers, gm],
  );
  const focus = effectiveFocus(savedFocus, layers);
  const [selected, select] = useState<Hit | null>(null);
  const [hover, setHover] = useState<Hit | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);

  const ordered = useMemo(() => [...data.sheets].reverse(), [data.sheets]);
  const multiple = data.sheets.length > 1;

  const index = selected ? selected.y * map.width + selected.x : -1;
  if (selected && !isInside(map, selected.x, selected.y)) closeCell();
  const activeFocus = preview && isShown(preview) ? preview.layer : focus;
  const cell = data.cells[index];
  // The board may have shrunk under a piece that is held.
  const landing =
    held?.landing && isInside(data.board, held.landing.x, held.landing.y) ? held.landing : null;
  const marker = held ? landing : (selected ?? hover);
  const landingOf = (from: LayerCell, down: Point, pointer: Point): Point | null => {
    const shape = data.cells[from.y * map.width + from.x];
    const over = (shape && renderer.current?.carry(shape, down, pointer)) ?? null;
    const isAllowed = over && (samePoint(over, from) || mover?.canMove(from.layer, from, over));
    return isAllowed ? over : null;
  };
  const marked =
    marker && isInside(map, marker.x, marker.y)
      ? data.cells[marker.y * map.width + marker.x]
      : null;

  const layersTitle = intl.formatMessage({
    defaultMessage: 'Layers',
    description: '3D layer bar',
  });

  // An element removed under the pointer fires no leave event.
  function isShown({ layer, requiredCell }: Preview) {
    if (layer === null) return true;
    const sheet = data.sheets.find(({ id }) => id === layer);
    return sheet != null && (requiredCell === undefined || sheet.tiles.has(requiredCell));
  }

  function closeCell() {
    select(null);
    setPreview(null);
  }

  const canPickUp = (hit: Hit): hit is Hit & LayerCell =>
    !!mover && hit.movable && hit.layer != null;

  function letGo() {
    setHeld(null);
    renderer.current?.lockView(false);
  }

  function setFocus(next: string | null) {
    setPreview(null);
    onFocus(next);
  }

  function toggleFocus(id: string) {
    setFocus(focus === id ? null : id);
  }

  useLayoutEffect(() => {
    const el = canvas.current!;
    el.focus({ preventScroll: true });
    try {
      const instance = createRenderer(el, pose, onFail, selection.current!, () => {
        laserLayer.current?.draw();
        peerLayer.current?.draw();
      });
      const lasers = createLaserLayer(laserCanvas.current!, laserTracker, instance.laserProjection);
      renderer.current = instance;
      laserLayer.current = lasers;
      peerLayer.current = createPeerLayer(peerCanvas.current!, instance.cellOutline);
      return () => {
        lasers.dispose();
        laserLayer.current = null;
        peerLayer.current = null;
        instance.dispose();
        renderer.current = null;
      };
    } catch {
      onFail();
    }
  }, [pose, laserTracker, onFail]);

  const update = useEffectEvent(() => {
    const piece = held && { ...held.from, over: landing ?? held.from };
    renderer.current?.update(data, emoji, activeFocus, piece);
  });
  useLayoutEffect(() => {
    try {
      update();
    } catch {
      onFail();
    }
  }, [data, emoji, onFail, held]);

  useLayoutEffect(() => {
    renderer.current?.refreshEmoji();
  }, [version]);

  useLayoutEffect(() => {
    renderer.current?.focus(activeFocus);
  }, [activeFocus]);

  useLayoutEffect(() => {
    renderer.current?.highlight(marked ?? null);
  }, [marked, data]);

  // After the scene update above, which moves the surfaces the cursors sit on.
  useLayoutEffect(() => {
    peerLayer.current?.setPeers(peers, ({ x, y }) => data.cells[y * map.width + x]);
  }, [peers, data, map.width]);

  const hoverX = hover?.x;
  const hoverY = hover?.y;
  const publishHover = useEffectEvent((cell: Point | null) => onHover?.(cell));
  useEffect(() => {
    publishHover(hoverX == null || hoverY == null ? null : { x: hoverX, y: hoverY });
  }, [hoverX, hoverY]);
  useEffect(() => () => publishHover(null), []);

  const { grid, width, height } = map;
  useLayoutEffect(() => {
    laserLayer.current?.setMeasurements({
      map: { grid, width, height },
      distanceLabel: (count) => formatLaserDistance(intl, count),
    });
  }, [grid, width, height, intl, laserTracker]);

  return (
    <div
      className="@container relative min-h-0 flex-1 overflow-hidden"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        if (held) letGo();
        else if (selected) closeCell();
        else if (focus !== null) setFocus(null);
        else onExit();
        canvas.current?.focus();
      }}
    >
      <canvas
        ref={canvas}
        tabIndex={0}
        className={clsx(
          'absolute inset-0 h-full w-full touch-none outline-none',
          held && landing && 'cursor-grabbing',
          held && !landing && 'cursor-not-allowed',
          !held && hover && canPickUp(hover) && 'cursor-grab',
        )}
        style={{ background: BACKDROP_CSS }}
        onPointerDown={(e) => {
          e.currentTarget.focus();
          if (held) return;
          setHover(null);
          start.current = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
          if (!start.current) return;
          const hit = renderer.current?.pick(e.clientX, e.clientY);
          if (!hit || !canPickUp(hit)) return;
          // A finger that lands on a piece is far more often turning the view, so it only takes
          // the piece of the cell that is open.
          if (e.pointerType === 'touch' && !samePoint(selected, hit)) return;
          setHeld({ from: hit, pointerId: e.pointerId, isDrag: false, landing: hit });
          renderer.current?.lockView(true);
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const down = start.current;
          if (held && down) {
            if (e.pointerId !== held.pointerId) return;
            const { from } = held;
            const pointer = { x: e.clientX, y: e.clientY };
            if (!held.isDrag && isWithinSlop(down, pointer)) return;
            const landing = landingOf(from, down, pointer);
            if (!held.isDrag || held.landing?.x !== landing?.x || held.landing?.y !== landing?.y)
              setHeld({ ...held, isDrag: true, landing });
            return;
          }
          if (e.buttons || selected || e.pointerType === 'touch') return;
          const hit = renderer.current?.pick(e.clientX, e.clientY) ?? null;
          if (hit?.x !== hover?.x || hit?.y !== hover?.y || hit?.layer !== hover?.layer)
            setHover(hit);
        }}
        onPointerLeave={() => setHover(null)}
        onPointerCancel={(e) => {
          if (e.pointerId === held?.pointerId) letGo();
        }}
        onPointerUp={(e) => {
          if (held && e.pointerId !== held.pointerId) return;
          const down = start.current;
          start.current = null;
          if (held) letGo();
          const pointer = { x: e.clientX, y: e.clientY };
          const isClick = down && isWithinSlop(down, pointer);
          if (held && down && (held.isDrag || !isClick)) {
            const { from } = held;
            // The pointer may have moved, and the map changed, since the last render.
            const to = landingOf(from, down, pointer);
            if (!to || samePoint(to, from)) return;
            mover?.move(from.layer, from, to);
            if (samePoint(selected, from)) select({ ...to, layer: from.layer, movable: true });
            return;
          }
          if (!isClick) return;
          // A piece that was pressed has risen since, and may no longer be under the pointer.
          const hit = held?.from ?? renderer.current?.pick(e.clientX, e.clientY) ?? null;
          select((prev) => (hit && prev && hit.x === prev.x && hit.y === prev.y ? null : hit));
        }}
      />
      <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full">
        <path ref={selection} fill="#ffcf5540" stroke="#ffcf55" strokeWidth={2} />
      </svg>
      <canvas ref={laserCanvas} aria-hidden className="pointer-events-none absolute inset-0" />
      <canvas ref={peerCanvas} aria-hidden className="pointer-events-none absolute inset-0" />

      <Card className="absolute top-2 left-2 flex p-1">
        <PaneHeaderButton onClick={onExit}>
          <Icon icon={ArrowLeft} />
          {intl.formatMessage({ defaultMessage: 'Back to 2D' })}
        </PaneHeaderButton>
      </Card>

      {cell && (
        <Card className="absolute top-16 left-2 flex max-h-[60%] w-60 max-w-[85%] flex-col overflow-y-auto p-1 text-sm">
          <div className="flex items-center justify-between py-1 pr-1 pl-2">
            <h3 className="text-text-secondary text-xs font-semibold tabular-nums">
              {formatCoordinate(map.grid, cell)}
            </h3>
            <NoteIconButton
              label={intl.formatMessage(uiMessages.close)}
              onClick={() => {
                closeCell();
                canvas.current?.focus();
              }}
            >
              <Icon icon={X} />
            </NoteIconButton>
          </div>
          <div className="flex flex-col gap-0.5" onPointerLeave={() => setPreview(null)}>
            {ordered.map((sheet) => {
              const tile = sheet.tiles.get(index);
              if (!tile) return null;
              const text = splitCellText(tile.text, map.grid);
              const badge = tile.parts?.badge?.value ?? '';
              return (
                <button
                  key={sheet.id}
                  type="button"
                  className="hover:bg-surface-selectable-hover aria-pressed:bg-surface-selectable-selected focus-visible:ring-border-focus flex w-full cursor-pointer items-start gap-2 rounded-sm px-2 py-1.5 text-left outline-none focus-visible:ring-2 disabled:cursor-default"
                  disabled={!multiple}
                  aria-pressed={sheet.id === focus}
                  onClick={() => toggleFocus(sheet.id)}
                  onPointerEnter={(e) => {
                    if (multiple && e.pointerType !== 'touch')
                      setPreview({ layer: sheet.id, requiredCell: index });
                  }}
                >
                  <CellSwatch
                    hasMappedColors
                    grid={map.grid}
                    cell={{
                      text: tile.text,
                      bg: tile.parts?.bg?.value ?? null,
                      fg: tile.parts?.text?.value.fg ?? tile.parts?.facing?.value.fg ?? null,
                      badge,
                    }}
                    twemojiBaseUrl={twemojiBaseUrl}
                    size={24}
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex min-h-6 items-center justify-between gap-2">
                      <LayerLabel
                        sheet={sheet}
                        className={selected?.layer === sheet.id ? 'font-medium' : undefined}
                      />
                      {badge && (
                        <span className="text-text-muted shrink-0 text-xs tabular-nums">
                          {intl.formatMessage(uiMessages.badge)} {badge}
                        </span>
                      )}
                    </span>
                    {text.truncated ? (
                      <NoteDetailText text={text.detail} />
                    ) : (
                      <span className="sr-only">{text.inline}</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </Card>
      )}

      {!ordered.length && (
        <div className="pointer-events-none absolute inset-x-0 top-16 flex justify-center">
          <Card className="text-text-secondary px-3 py-2 text-sm">
            {intl.formatMessage({ defaultMessage: 'No visible layers' })}
          </Card>
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-2 bottom-2 flex flex-wrap-reverse items-end justify-between gap-2 @md:flex-nowrap">
        {multiple && (
          <Card
            role="toolbar"
            aria-label={layersTitle}
            className="flex max-w-full min-w-0 items-center gap-0.5 overflow-x-auto p-1"
            // Not on the buttons, or crossing a gap would flash all layers.
            onPointerLeave={() => setPreview(null)}
          >
            <PaneHeaderButton
              active={focus === null}
              className="shrink-0"
              onClick={() => setFocus(null)}
              onPointerEnter={(e) => {
                if (e.pointerType !== 'touch') setPreview({ layer: null });
              }}
            >
              {intl.formatMessage({
                defaultMessage: 'All',
                description: 'Show all layers in 3D view',
              })}
            </PaneHeaderButton>
            <Separator />
            {data.sheets.map((sheet) => (
              <PaneHeaderButton
                key={sheet.id}
                active={focus === sheet.id}
                className="shrink-0"
                onClick={() => toggleFocus(sheet.id)}
                onPointerEnter={(e) => {
                  if (e.pointerType !== 'touch') setPreview({ layer: sheet.id });
                }}
              >
                <LayerLabel sheet={sheet} />
              </PaneHeaderButton>
            ))}
          </Card>
        )}

        <Card className="ml-auto flex shrink-0 items-center gap-0.5 p-1">
          <IconButton
            label={intl.formatMessage(uiMessages.zoomOut)}
            tooltipPlacement="top-end"
            onClick={() => renderer.current?.zoom(1 / 1.25)}
          >
            <Icon icon={ZoomOut} />
          </IconButton>
          <IconButton
            label={intl.formatMessage(uiMessages.zoomIn)}
            tooltipPlacement="top-end"
            onClick={() => renderer.current?.zoom(1.25)}
          >
            <Icon icon={ZoomIn} />
          </IconButton>
          <Separator />
          <IconButton
            label={intl.formatMessage({ defaultMessage: 'Rotate left' })}
            tooltipPlacement="top-end"
            onClick={() => renderer.current?.rotate(-1)}
          >
            <Icon icon={RotateCcw} />
          </IconButton>
          <IconButton
            label={intl.formatMessage({ defaultMessage: 'Rotate right' })}
            tooltipPlacement="top-end"
            onClick={() => renderer.current?.rotate(1)}
          >
            <Icon icon={RotateCw} />
          </IconButton>
          <Separator />
          <IconButton
            label={intl.formatMessage({ defaultMessage: 'Reset view' })}
            tooltipPlacement="top-end"
            onClick={() => renderer.current?.reset()}
          >
            <Icon icon={Maximize2} />
          </IconButton>
        </Card>
      </div>
    </div>
  );
}
