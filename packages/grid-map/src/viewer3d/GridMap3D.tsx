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
import { isInside, type Layer, type Point } from '../model';
import { splitCellText } from '../text';
import { BACKDROP_CSS } from './backdrop';
import { effectiveFocus, project, type Board, type Sheet } from './projection';
import { createLaserLayer } from './laserLayer';
import { createPeerLayer } from './peerLayer';
import { createRenderer } from './renderer';
import type { Hit } from './table';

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
  pose: RefObject<string | null>;
  focus: string | null;
  onFocus: (layer: string | null) => void;
  onExit: () => void;
  onFail: () => void;
}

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
  useImperativeHandle(ref, () => ({ capture: () => renderer.current?.capture() ?? null }), []);
  const start = useRef<Point | null>(null);
  const version = useSyncExternalStore(emoji.subscribe, emoji.getVersion);
  const data = useMemo(() => project(map, layers, gm), [map, layers, gm]);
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
  const marker = selected ?? hover;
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

  const update = useEffectEvent(() => renderer.current?.update(data, emoji, activeFocus));
  useLayoutEffect(() => {
    try {
      update();
    } catch {
      onFail();
    }
  }, [data, emoji, onFail]);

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
        if (selected) closeCell();
        else if (focus !== null) setFocus(null);
        else onExit();
        canvas.current?.focus();
      }}
    >
      <canvas
        ref={canvas}
        tabIndex={0}
        className="absolute inset-0 h-full w-full touch-none outline-none"
        style={{ background: BACKDROP_CSS }}
        onPointerDown={(e) => {
          e.currentTarget.focus();
          setHover(null);
          start.current = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
        }}
        onPointerMove={(e) => {
          if (e.buttons || selected || e.pointerType === 'touch') return;
          const hit = renderer.current?.pick(e.clientX, e.clientY) ?? null;
          if (hit?.x !== hover?.x || hit?.y !== hover?.y || hit?.layer !== hover?.layer)
            setHover(hit);
        }}
        onPointerLeave={() => setHover(null)}
        onPointerUp={(e) => {
          const down = start.current;
          start.current = null;
          if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
          const hit = renderer.current?.pick(e.clientX, e.clientY) ?? null;
          select((prev) => (hit && prev && hit.x === prev.x && hit.y === prev.y ? null : hit));
        }}
      />
      <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full">
        <path ref={selection} fill="#ffcf5540" stroke="#ffcf55" strokeWidth={2} />
      </svg>
      <canvas ref={laserCanvas} aria-hidden className="pointer-events-none absolute inset-0" />
      <canvas ref={peerCanvas} aria-hidden className="pointer-events-none absolute inset-0" />

      <Card className="absolute top-2 left-2 flex p-1">
        <PaneHeaderButton aria-pressed={undefined} onClick={onExit}>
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
              const text = splitCellText(tile.text);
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
                    grid={map.grid}
                    cell={{
                      text: tile.text,
                      bg: tile.parts?.bg?.value ?? null,
                      fg: tile.parts?.text?.value.fg ?? null,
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
