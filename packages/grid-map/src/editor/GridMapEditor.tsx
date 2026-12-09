import { useIsTouch } from '@boluo/ui/hooks/useIsTouch';
import clsx from 'clsx';
import {
  type FC,
  type KeyboardEvent as ReactKeyboardEvent,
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
import { SelectionActions, SidePanel, StatusBar, ToolOptions, Toolbar } from './panels';
import {
  type Modifiers,
  type Tool,
  TOOL_SHORTCUTS,
  createEditorState,
  editorReducer,
  erasedLayers,
  fitView,
  noModifiers,
  otherTarget,
  zoomView,
} from './state';
import { TwemojiCache } from './twemoji';

export interface GridMapEditorProps {
  /** The map to start with. Only read on mount. */
  initialMap?: GridMap;
  /** Where Twemoji SVGs are served from. Without it, the system emoji font is used. */
  twemojiBaseUrl?: string;
  className?: string;
}

const TOOL_BY_KEY = new Map(
  Object.entries(TOOL_SHORTCUTS).map(([tool, key]) => [key.toLowerCase(), tool as Tool]),
);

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
  const viewportRef = useRef<HTMLDivElement>(null);
  const textInputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const { map, layer, selection } = state;

  // Modifier keys are tracked globally so that the status bar hint follows them while hovering.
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

  const viewportSize = () => {
    const viewport = viewportRef.current;
    return viewport == null ? null : { width: viewport.clientWidth, height: viewport.clientHeight };
  };

  const zoomAtCenter = (factor: number) => {
    const size = viewportSize();
    if (size == null) return;
    dispatch({
      type: 'setView',
      view: zoomView(state.view, factor, size.width / 2, size.height / 2),
    });
  };

  const fit = () => {
    const size = viewportSize();
    if (size == null) return;
    dispatch({ type: 'setView', view: fitView(map, size.width, size.height) });
  };

  /** Set the current paint target's color, or the other one. */
  const setColor = (color: Color, other: boolean) => {
    const target = other ? otherTarget(state.paintTarget) : state.paintTarget;
    dispatch({ type: 'setColor', target, color });
  };

  const fillColor = state.colors[state.paintTarget];
  const selectionActions = (
    <SelectionActions
      fillColor={fillColor}
      onDuplicate={() =>
        dispatch({ type: 'execute', ...duplicateSelection(map, layer, selection) })
      }
      onFill={() =>
        dispatch({
          type: 'execute',
          command: fillSelection(map, layer, selection, { [state.paintTarget]: fillColor }),
        })
      }
      onClear={() =>
        dispatch({ type: 'execute', command: clearSelection(map, [layer], selection) })
      }
      onDeselect={() => dispatch({ type: 'setSelection', selection: emptySelection })}
    />
  );

  const focusEditor = () => rootRef.current?.focus({ preventScroll: true });

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
      return;
    }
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
      textInputRef.current?.focus();
      textInputRef.current?.select();
      return handled();
    }
    if (key === 'Delete' || key === 'Backspace') {
      const layers = erasedLayers(event.shiftKey ? 'all' : 'layer', layer);
      dispatch({ type: 'execute', command: clearSelection(map, layers, selection) });
      return handled();
    }
    if (key.startsWith('Arrow')) {
      const dx = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
      const dy = key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : 0;
      if (selection.size > 0) {
        const [from, to] = nudge(map.grid, dx, dy);
        dispatch({ type: 'execute', ...moveSelection(map, layer, selection, from, to, ctrl) });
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
      className={clsx(
        'GridMapEditor bg-pane-bg text-text-primary flex h-full min-h-0 w-full flex-col outline-none',
        className,
      )}
    >
      <Toolbar state={state} dispatch={dispatch} onZoom={zoomAtCenter} onFit={fit} />
      <ToolOptions state={state} dispatch={dispatch} />
      <div className="flex min-h-0 flex-1 flex-col-reverse md:flex-row">
        <SidePanel
          state={state}
          dispatch={dispatch}
          twemojiBaseUrl={twemojiBaseUrl}
          textInputRef={textInputRef}
          onColor={setColor}
          onDone={focusEditor}
        />
        <div ref={viewportRef} className="bg-surface-canvas min-h-0 min-w-0 flex-1 basis-0">
          <MapCanvas
            state={state}
            dispatch={dispatch}
            panning={spaceHeld}
            emoji={emoji}
            hover={hover}
            onHover={setHover}
            selectionActions={selectionActions}
          />
        </div>
      </div>
      <StatusBar state={state} hover={hover} modifiers={modifiers} />
    </div>
  );
};
