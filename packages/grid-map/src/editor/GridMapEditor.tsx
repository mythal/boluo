import { useIsTouch } from '@boluo/ui/hooks/useIsTouch';
import clsx from 'clsx';
import {
  type FC,
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { nudge } from '../geometry';
import { type Color, type GridMap, type Point, createGridMap } from '../model';
import { clearSelection, duplicateSelection, fillSelection, moveSelection } from '../operations';
import { PALETTE, PALETTE_DIGITS } from '../presets';
import { emptySelection, selectAll } from '../selection';
import { MapCanvas } from './MapCanvas';
import {
  PropertiesPanel,
  SelectionActions,
  StatusHint,
  ToolOptions,
  Toolbar,
  ZoomControls,
} from './panels';
import {
  type Modifiers,
  TOOLS,
  TOOL_SHORTCUTS,
  type Area,
  createEditorState,
  editorReducer,
  fitView,
  noModifiers,
  otherTarget,
  visibleLayers,
  zoomView,
} from './state';
import { TwemojiCache } from './twemoji';

export interface GridMapEditorProps {
  /** Only read on mount. */
  initialMap?: GridMap;
  /** Ends with `/`. Without it, the system emoji font is used. */
  twemojiBaseUrl?: string;
  className?: string;
}

const TOOL_BY_KEY = new Map(TOOLS.map((tool) => [TOOL_SHORTCUTS[tool].toLowerCase(), tool]));

export const GridMapEditor: FC<GridMapEditorProps> = ({
  initialMap,
  twemojiBaseUrl,
  className,
}) => {
  const isTouch = useIsTouch();
  const [state, dispatch] = useReducer(editorReducer, initialMap, (map) =>
    createEditorState(map ?? createGridMap(30, 20), isTouch),
  );
  const emoji = useMemo(() => new TwemojiCache(twemojiBaseUrl), [twemojiBaseUrl]);
  const [hover, setHover] = useState<Point | null>(null);
  const [modifiers, setModifiers] = useState<Modifiers>(noModifiers);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [panelOpen, setPanelOpen] = useState(!isTouch);
  const viewportRef = useRef<HTMLDivElement>(null);
  const topBarRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const bottomBarRef = useRef<HTMLDivElement>(null);
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const focusTextOnMountRef = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const { map, layer, selection, hiddenLayers } = state;
  const layers = useMemo(() => visibleLayers(map, hiddenLayers), [map, hiddenLayers]);

  const setTextInput = useCallback((input: HTMLInputElement | null) => {
    textInputRef.current = input;
    if (input != null && focusTextOnMountRef.current) {
      focusTextOnMountRef.current = false;
      input.focus();
      input.select();
    }
  }, []);

  const focusTextInput = () => {
    const input = textInputRef.current;
    if (input != null) {
      input.focus();
      input.select();
    } else {
      focusTextOnMountRef.current = true;
      dispatch({ type: 'setTool', tool: 'text' });
    }
  };

  useEffect(() => {
    const update = (event: KeyboardEvent) =>
      setModifiers({ shift: event.shiftKey, ctrl: event.ctrlKey || event.metaKey });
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

  const visibleArea = (): Area | null => {
    const viewport = viewportRef.current?.getBoundingClientRect();
    if (viewport == null) return null;
    const top = (topBarRef.current?.getBoundingClientRect().bottom ?? viewport.top) - viewport.top;
    const left = (panelRef.current?.getBoundingClientRect().right ?? viewport.left) - viewport.left;
    const bottom =
      viewport.bottom - (bottomBarRef.current?.getBoundingClientRect().top ?? viewport.bottom);
    return {
      x: left,
      y: top,
      width: viewport.width - left,
      height: viewport.height - top - bottom,
    };
  };

  const zoomAtCenter = (factor: number) => {
    const area = visibleArea();
    if (area == null) return;
    const x = area.x + area.width / 2;
    const y = area.y + area.height / 2;
    dispatch({ type: 'setView', view: zoomView(state.view, factor, x, y) });
  };

  const fit = () => {
    const area = visibleArea();
    if (area == null) return;
    dispatch({ type: 'setView', view: fitView(map, area) });
  };

  const setColor = (color: Color, other: boolean) => {
    const target = other ? otherTarget(state.paintTarget) : state.paintTarget;
    dispatch({ type: 'setColor', target, color });
  };

  const clearCurrentSelection = () =>
    dispatch({ type: 'execute', base: map, command: clearSelection(map, layer, selection) });

  const fillColor = state.colors[state.paintTarget];
  const selectionActions = (
    <SelectionActions
      fillColor={fillColor}
      onDuplicate={() =>
        dispatch({ type: 'execute', base: map, ...duplicateSelection(map, layer, selection) })
      }
      onFill={() =>
        dispatch({
          type: 'execute',
          base: map,
          command: fillSelection(map, layer, selection, { [state.paintTarget]: fillColor }),
        })
      }
      onClear={clearCurrentSelection}
      onDeselect={() => dispatch({ type: 'setSelection', selection: emptySelection })}
    />
  );

  const focusEditor = () => rootRef.current?.focus({ preventScroll: true });

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || event.defaultPrevented) return;
    const ctrl = event.ctrlKey || event.metaKey;
    const key = event.key;
    const handled = (): void => event.preventDefault();

    if (ctrl) {
      const lower = key.toLowerCase();
      if (lower === 'z') {
        dispatch({ type: event.shiftKey ? 'redo' : 'undo' });
        return handled();
      }
      if (lower === 'y') {
        dispatch({ type: 'redo' });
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
    if (key.startsWith('Arrow')) {
      const dx = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
      const dy = key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : 0;
      if (selection.size > 0) {
        const [from, to] = nudge(map.grid, dx, dy);
        dispatch({
          type: 'execute',
          base: map,
          ...moveSelection(map, layer, selection, from, to, ctrl),
        });
      } else {
        const { view } = state;
        dispatch({
          type: 'setView',
          view: { ...view, x: view.x - dx * view.cellSize, y: view.y - dy * view.cellSize },
        });
      }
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
  };

  return (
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
      <div ref={viewportRef} className="absolute inset-0">
        <MapCanvas
          state={state}
          dispatch={dispatch}
          panning={spaceHeld}
          layers={layers}
          emoji={emoji}
          hover={hover}
          onHover={setHover}
          onMeasured={fit}
          onFocusEditor={focusEditor}
          onFocusText={focusTextInput}
          selectionActions={selectionActions}
        />
      </div>
      <div className="pointer-events-none absolute inset-0 flex flex-col gap-2 p-2">
        <div ref={topBarRef} className="flex flex-wrap items-stretch gap-2">
          <Toolbar
            state={state}
            dispatch={dispatch}
            panelOpen={panelOpen}
            onTogglePanel={() => {
              dispatch({ type: 'setHoveredLayer', layer: null });
              setPanelOpen((open) => !open);
            }}
          />
          <ToolOptions
            state={state}
            dispatch={dispatch}
            panelOpen={panelOpen}
            twemojiBaseUrl={twemojiBaseUrl}
            textInputRef={setTextInput}
            onDone={focusEditor}
          />
        </div>
        <div className="flex min-h-0 flex-1 items-start">
          {panelOpen && (
            <div ref={panelRef} className="flex max-h-full min-h-0">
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
        <div ref={bottomBarRef} className="flex items-end justify-between gap-2">
          {isTouch ? (
            <span />
          ) : (
            <StatusHint state={state} layers={layers} hover={hover} modifiers={modifiers} />
          )}
          <ZoomControls cellSize={state.view.cellSize} onZoom={zoomAtCenter} onFit={fit} />
        </div>
      </div>
    </div>
  );
};
