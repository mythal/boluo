import { useIsTouch } from '@boluo/ui/hooks/useIsTouch';
import clsx from 'clsx';
import {
  type FC,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useIntl } from 'react-intl';
import { type Command } from '../command';
import { nudgeTarget } from '../geometry';
import { type Color, type GridMap, type Point } from '../model';
import {
  type ResizeAnchor,
  clearSelection,
  duplicateSelection,
  fillSelection,
  moveSelection,
  resizeGridMap,
  resizeOffset,
} from '../operations';
import { PALETTE, PALETTE_DIGITS } from '../presets';
import { emptySelection, selectAll } from '../selection';
import { HelpButton } from './HelpButton';
import { LayerShiftMenu } from './LayerShiftMenu';
import { type LaserStroke, type PeerLaser } from './laser';
import { layoutFor } from './layout';
import { MapCanvas } from './MapCanvas';
import { uiMessages } from './messages';
import { type PeerCursor } from './render';
import { ResizeMapMenu } from './ResizeMapMenu';
import { rulerHeaderSize } from './rulers';
import { TooltipGroup } from './Tooltip';
import {
  PropertiesPanel,
  SelectionActions,
  StatusHint,
  ToolOptions,
  Toolbar,
  ZoomControls,
} from './panels';
import {
  DEFAULT_VIEW,
  type EditAction,
  type EditorAction,
  type EditorState,
  type LayerShiftMode,
  type Modifiers,
  TOOLS,
  TOOL_SHORTCUTS,
  type View,
  createEditorState,
  editorReducer,
  fitView,
  applyEdit,
  isViewTool,
  noModifiers,
  otherTarget,
  visibleLayers,
  zoomView,
} from './state';
import { TwemojiCache } from './twemoji';
import { useViewportInsets } from './useViewportInsets';

type LayerShiftProps =
  | { layerShift: LayerShiftMode; onLayerShiftChange: (mode: LayerShiftMode) => void }
  | { layerShift?: never; onLayerShiftChange?: never };

export type GridMapEditorProps = LayerShiftProps & {
  /** Changing its contents replaces the working map. Undo then skips cells changed since. */
  map: GridMap;
  readOnly?: boolean;
  onCommand?: (command: Command) => void;
  onReplace?: (map: GridMap) => void;
  /** Must end with `/`. */
  twemojiBaseUrl?: string;
  banner?: ReactNode;
  onHoverChange?: (cell: Point | null) => void;
  peers?: readonly PeerCursor[];
  laserColor?: Color;
  onLaserChange?: (stroke: LaserStroke | null, immediate?: boolean) => void;
  peerLasers?: readonly PeerLaser[];
  overlayClassName?: string;
  className?: string;
};

const NO_PEERS: readonly PeerCursor[] = [];
const NO_PEER_LASERS: readonly PeerLaser[] = [];
const NOTICE_MS = 4000;

const TOOL_BY_KEY = new Map(TOOLS.map((tool) => [TOOL_SHORTCUTS[tool].toLowerCase(), tool]));

const useEditorState = (
  init: () => EditorState,
  readOnly: boolean,
  onCommand: ((command: Command) => void) | undefined,
) => {
  const [state, setState] = useState(init);
  const stateRef = useRef(state);
  const readOnlyRef = useRef(readOnly);
  const onCommandRef = useRef(onCommand);
  useLayoutEffect(() => {
    readOnlyRef.current = readOnly;
    onCommandRef.current = onCommand;
  }, [readOnly, onCommand]);
  // Runs the reducer outside React so each change is reported exactly once.
  const dispatch = useCallback((action: EditorAction) => {
    const prev = stateRef.current;
    let next: EditorState;
    if (action.type === 'edit') {
      if (readOnlyRef.current) return;
      const result = applyEdit(prev, action.edit);
      next = result.state;
      if (result.command != null) onCommandRef.current?.(result.command);
    } else {
      next = editorReducer(prev, action);
    }
    if (next === prev) return;
    stateRef.current = next;
    setState(next);
  }, []);
  return [state, dispatch] as const;
};

export const GridMapEditor: FC<GridMapEditorProps> = ({
  map: mapProp,
  readOnly = false,
  onCommand,
  onReplace,
  twemojiBaseUrl,
  banner,
  onHoverChange,
  peers = NO_PEERS,
  laserColor,
  onLaserChange,
  peerLasers = NO_PEER_LASERS,
  overlayClassName,
  className,
  layerShift: layerShiftProp,
  onLayerShiftChange,
}) => {
  const isTouch = useIsTouch();
  const [state, dispatch] = useEditorState(
    () => createEditorState(mapProp, isTouch),
    readOnly,
    onCommand,
  );
  const [view, setView] = useState<View>(DEFAULT_VIEW);
  const lastMapProp = useRef(mapProp);
  const replaceMap = useEffectEvent((map: GridMap) => dispatch({ type: 'replaceMap', map }));
  useLayoutEffect(() => {
    if (mapProp === lastMapProp.current) return;
    lastMapProp.current = mapProp;
    replaceMap(mapProp);
  }, [mapProp]);
  const emoji = useMemo(() => new TwemojiCache(twemojiBaseUrl), [twemojiBaseUrl]);
  const [hover, setHover] = useState<Point | null>(null);
  const intl = useIntl();
  const [moveCancelledAt, setMoveCancelledAt] = useState<number | null>(null);
  useEffect(() => {
    if (moveCancelledAt == null) return;
    const timer = window.setTimeout(() => setMoveCancelledAt(null), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [moveCancelledAt]);
  const changeHover = (cell: Point | null) => {
    setHover(cell);
    onHoverChange?.(cell);
  };
  const [modifiers, setModifiers] = useState<Modifiers>(noModifiers);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [localLayerShift, setLocalLayerShift] = useState<LayerShiftMode>('editing');
  const layerShift = layerShiftProp ?? localLayerShift;
  const changeLayerShift = onLayerShiftChange ?? setLocalLayerShift;
  const [panelOpen, setPanelOpen] = useState(!isTouch);
  const {
    rulerInsets,
    area,
    visibleArea,
    setViewport,
    setOverlay,
    setTopBar,
    setPanel,
    setBottomBar,
  } = useViewportInsets(overlayClassName);
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const focusTextOnMountRef = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const { map, layer, selection, hiddenLayers } = state;
  const layers = useMemo(() => visibleLayers(map, hiddenLayers), [map, hiddenLayers]);

  const setTextInput = useCallback((input: HTMLInputElement | null) => {
    if (input == null) return;
    textInputRef.current = input;
    if (focusTextOnMountRef.current) {
      focusTextOnMountRef.current = false;
      input.focus();
      input.select();
    }
    return () => {
      if (textInputRef.current === input) textInputRef.current = null;
    };
  }, []);

  const focusTextInput = () => {
    const input = textInputRef.current;
    if (input != null) {
      input.focus();
      input.select();
    } else {
      focusTextOnMountRef.current = true;
      dispatch({ type: 'setTextMode', mode: 'text' });
    }
  };

  useEffect(() => {
    const update = (event: KeyboardEvent) =>
      setModifiers({
        shift: event.shiftKey,
        alt: event.altKey,
        ctrl: event.ctrlKey || event.metaKey,
      });
    const reset = () => {
      setModifiers(noModifiers);
      setSpaceHeld(false);
    };
    window.addEventListener('keydown', update);
    window.addEventListener('keyup', update);
    window.addEventListener('blur', reset);
    return () => {
      window.removeEventListener('keydown', update);
      window.removeEventListener('keyup', update);
      window.removeEventListener('blur', reset);
    };
  }, []);

  const zoomAtCenter = useCallback(
    (factor: number) => {
      const visible = visibleArea();
      if (visible == null) return;
      const x = visible.x + visible.width / 2;
      const y = visible.y + visible.height / 2;
      setView((current) => zoomView(current, factor, x, y));
    },
    [visibleArea],
  );

  const fit = useCallback(() => {
    const visible = visibleArea();
    if (visible == null) return;
    setView(fitView(map, visible, rulerHeaderSize(map)));
  }, [map, visibleArea]);

  const edit = (action: EditAction) => dispatch({ type: 'edit', edit: action });

  const setColor = useCallback(
    (color: Color, other: boolean) => {
      const target = other ? otherTarget(state.paintTarget) : state.paintTarget;
      dispatch({ type: 'setColor', target, color });
    },
    [dispatch, state.paintTarget],
  );

  const handleResize = useCallback(
    (width: number, height: number, anchor: ResizeAnchor) => {
      const next = resizeGridMap(map, width, height, anchor);
      if (next === map) return;
      const { dx, dy } = resizeOffset(map, width, height, anchor);
      if (dx !== 0 || dy !== 0) {
        const layout = layoutFor(map);
        setView((current) => {
          const origin = layout.center(current, { x: 0, y: 0 });
          const shifted = layout.center(current, { x: dx, y: dy });
          return {
            ...current,
            x: current.x - (shifted.x - origin.x),
            y: current.y - (shifted.y - origin.y),
          };
        });
      }
      dispatch({ type: 'replaceMap', map: next });
      onReplace?.(next);
    },
    [dispatch, map, onReplace],
  );

  const clearCurrentSelection = () =>
    edit({
      type: 'execute',
      revision: state.mapRevision,
      command: clearSelection(map, layer, selection),
    });

  const fillColor = state.colors[state.paintTarget];
  const selectionActions = (
    <SelectionActions
      fillColor={fillColor}
      onDuplicate={() =>
        edit({
          type: 'execute',
          revision: state.mapRevision,
          ...duplicateSelection(map, layer, selection),
        })
      }
      onFill={() =>
        edit({
          type: 'execute',
          revision: state.mapRevision,
          command: fillSelection(map, layer, selection, { [state.paintTarget]: fillColor }),
        })
      }
      onClear={clearCurrentSelection}
      onDeselect={() => dispatch({ type: 'setSelection', selection: emptySelection })}
    />
  );

  const focusEditor = useCallback(() => rootRef.current?.focus({ preventScroll: true }), []);

  const togglePanel = useCallback(() => {
    dispatch({ type: 'setHoveredLayer', layer: null });
    setPanelOpen((open) => !open);
  }, [dispatch]);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || event.defaultPrevented) return;
    const ctrl = event.ctrlKey || event.metaKey;
    const key = event.key;
    const handled = (): void => event.preventDefault();

    if (ctrl && !readOnly) {
      const lower = key.toLowerCase();
      if (lower === 'z') {
        edit({ type: event.shiftKey ? 'redo' : 'undo' });
        return handled();
      }
      if (lower === 'y') {
        edit({ type: 'redo' });
        return handled();
      }
      if (lower === 'a') {
        dispatch({ type: 'setSelection', selection: selectAll(map) });
        return handled();
      }
    }

    if (key === ' ') {
      setSpaceHeld(true);
      return handled();
    }
    if (key.startsWith('Arrow')) {
      const dx = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
      const dy = key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : 0;
      if (selection.size > 0 && !readOnly) {
        const origin = { x: 0, y: 0 };
        const nudgeLayers =
          state.tool === 'move' && state.moveLayerMode === 'all'
            ? layers.map(({ id }) => id)
            : layer;
        edit({
          type: 'execute',
          revision: state.mapRevision,
          ...moveSelection(
            map,
            nudgeLayers,
            selection,
            origin,
            nudgeTarget(map.grid, dx, dy),
            ctrl,
          ),
        });
      } else {
        setView((current) => ({
          ...current,
          x: current.x - dx * current.cellSize,
          y: current.y - dy * current.cellSize,
        }));
      }
      return handled();
    }
    if (readOnly) {
      const tool = ctrl || event.altKey ? undefined : TOOL_BY_KEY.get(key.toLowerCase());
      if (tool != null && isViewTool(tool)) {
        dispatch({ type: 'setTool', tool });
        return handled();
      }
      return;
    }
    if (key === 'Escape') {
      dispatch({ type: 'setSelection', selection: emptySelection });
      return handled();
    }
    if (key === 'Enter') {
      focusTextInput();
      return handled();
    }
    if (key === 'Delete' || key === 'Backspace') {
      clearCurrentSelection();
      return handled();
    }
    if (ctrl || event.altKey) return;
    if (key === '+' || key === '=') {
      dispatch({ type: 'setBrushSize', size: state.brushSize + 1 });
      return handled();
    }
    if (key === '-' || key === '_') {
      dispatch({ type: 'setBrushSize', size: state.brushSize - 1 });
      return handled();
    }
    if (key === '[' || key === ']') {
      const index = map.layers.findIndex(({ id }) => id === layer);
      const next = map.layers[index + (key === ']' ? 1 : -1)];
      if (next != null) dispatch({ type: 'setLayer', layer: next.id });
      return handled();
    }
    // Use the physical key, since Shift changes the character (Shift+1 is "!").
    const digit = /^Digit([0-9])$/.exec(event.code)?.[1];
    if (digit != null) {
      const color = PALETTE[PALETTE_DIGITS.indexOf(digit as (typeof PALETTE_DIGITS)[number])];
      if (color != null) setColor(color, event.shiftKey);
      return handled();
    }
    const tool = TOOL_BY_KEY.get(key.toLowerCase());
    if (tool != null) {
      dispatch({ type: 'setTool', tool });
      return handled();
    }
  };

  const handleKeyUp = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === ' ') setSpaceHeld(false);
    // On Windows, releasing Alt alone moves focus to the browser menu.
    if (event.key === 'Alt') event.preventDefault();
  };

  return (
    <TooltipGroup>
      <div
        ref={rootRef}
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onKeyUp={handleKeyUp}
        onBlur={(event) => {
          if (event.target === event.currentTarget) setSpaceHeld(false);
        }}
        className={clsx(
          'GridMapEditor bg-surface-canvas text-text-primary relative h-full min-h-0 w-full overflow-hidden outline-none',
          className,
        )}
      >
        <div ref={setViewport} className="absolute inset-0">
          <MapCanvas
            state={state}
            view={view}
            onViewChange={setView}
            readOnly={readOnly}
            dispatch={dispatch}
            laserHeld={spaceHeld}
            modifiers={modifiers}
            layers={layers}
            emoji={emoji}
            hover={hover}
            onHover={changeHover}
            peers={peers}
            laserColor={laserColor}
            onLaserChange={onLaserChange}
            peerLasers={peerLasers}
            rulerInsets={rulerInsets}
            viewportArea={area}
            onMoveCancelled={() => setMoveCancelledAt(Date.now())}
            onMeasured={fit}
            onFocusEditor={focusEditor}
            onFocusText={focusTextInput}
            selectionActions={selectionActions}
            layerShift={readOnly ? 'off' : layerShift}
          />
        </div>
        <div
          ref={setOverlay}
          className={clsx(
            'pointer-events-none absolute inset-0 flex flex-col gap-2 p-2',
            overlayClassName,
          )}
        >
          <div ref={setTopBar} className="flex flex-col gap-2">
            {banner != null && <div className="pointer-events-auto">{banner}</div>}
            <div className="flex flex-wrap items-stretch gap-2">
              <Toolbar
                state={state}
                dispatch={dispatch}
                panelOpen={panelOpen}
                readOnly={readOnly}
                onTogglePanel={togglePanel}
              />
              {(!readOnly || state.tool === 'laser') && (
                <ToolOptions
                  state={state}
                  dispatch={dispatch}
                  panelOpen={panelOpen}
                  twemojiBaseUrl={twemojiBaseUrl}
                  textInputRef={setTextInput}
                  onDone={focusEditor}
                />
              )}
            </div>
          </div>
          <div className="flex min-h-0 flex-1 items-start">
            {panelOpen && !readOnly && (
              <div ref={setPanel} className="flex max-h-full min-h-0">
                <PropertiesPanel
                  state={state}
                  dispatch={dispatch}
                  twemojiBaseUrl={twemojiBaseUrl}
                  textInputRef={setTextInput}
                  onColor={setColor}
                  onDone={focusEditor}
                />
              </div>
            )}
          </div>
          <div ref={setBottomBar} className="flex items-end justify-between gap-2">
            {moveCancelledAt != null ? (
              <span
                role="status"
                className="bg-state-warning-bg text-state-warning-text border-state-warning-border pointer-events-auto rounded-md border px-2 py-1 text-xs"
              >
                {intl.formatMessage(uiMessages.moveCancelled)}
              </span>
            ) : isTouch ? (
              <span />
            ) : (
              <StatusHint
                state={state}
                layers={layers}
                hover={hover}
                modifiers={modifiers}
                readOnly={readOnly}
              />
            )}
            <ZoomControls cellSize={view.cellSize} onZoom={zoomAtCenter} onFit={fit}>
              {!readOnly && (
                <>
                  <ResizeMapMenu map={map} onResize={handleResize} onClose={focusEditor} />
                  <LayerShiftMenu
                    mode={layerShift}
                    onChange={changeLayerShift}
                    onClose={focusEditor}
                  />
                </>
              )}
              <HelpButton isTouch={isTouch} readOnly={readOnly} onClose={focusEditor} />
            </ZoomControls>
          </div>
        </div>
      </div>
    </TooltipGroup>
  );
};
