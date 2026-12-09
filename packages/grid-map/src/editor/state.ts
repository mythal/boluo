import { type Command } from '../command';
import { type History, emptyHistory, execute, redo, undo } from '../history';
import { type Color, type GridMap, type LayerId, LAYERS } from '../model';
import { MAX_BRUSH_SIZE, MIN_BRUSH_SIZE } from '../operations';
import { PALETTE } from '../presets';
import {
  type Selection,
  type SelectionMode,
  emptySelection,
  selectionModeFromModifiers,
} from '../selection';
import { layoutFor } from './layout';

export const TOOLS = ['brush', 'text', 'eraser', 'select', 'move', 'picker', 'pan'] as const;

export type Tool = (typeof TOOLS)[number];

export const TOOL_SHORTCUTS: Readonly<Record<Tool, string>> = {
  brush: 'B',
  text: 'T',
  eraser: 'E',
  select: 'R',
  move: 'M',
  picker: 'O',
  pan: 'H',
};

export interface Modifiers {
  readonly shift: boolean;
  readonly ctrl: boolean;
}

export const noModifiers: Modifiers = { shift: false, ctrl: false };

/*
 * Modifier keys are desktop shortcuts that temporarily flip a visible setting.
 * Everything they do is also reachable without a keyboard, for touch screens.
 */

/** The color the brush paints: Shift paints the other one. */
export const effectivePaintTarget = (state: EditorState, { shift }: Modifiers): PaintTarget =>
  shift ? otherTarget(state.paintTarget) : state.paintTarget;

/** Shift flips the eraser scope. */
export const effectiveEraseScope = (state: EditorState, { shift }: Modifiers): EraseScope =>
  shift ? (state.eraseScope === 'layer' ? 'all' : 'layer') : state.eraseScope;

export const erasedLayers = (scope: EraseScope, layer: LayerId): readonly LayerId[] =>
  scope === 'all' ? LAYERS : [layer];

/** Held modifiers pick the selection mode; otherwise the toolbar setting applies. */
export const effectiveSelectionMode = (
  state: EditorState,
  { shift, ctrl }: Modifiers,
): SelectionMode => (shift || ctrl ? selectionModeFromModifiers(ctrl, shift) : state.selectionMode);

export interface View {
  /** Pixels per cell. */
  readonly cellSize: number;
  /** Position of the map's top-left corner in the viewport, in CSS pixels. */
  readonly x: number;
  readonly y: number;
}

/** Which of the two current colors the brush paints and palette clicks set. */
export type PaintTarget = 'bg' | 'fg';

export const otherTarget = (target: PaintTarget): PaintTarget => (target === 'bg' ? 'fg' : 'bg');

export type EraseScope = 'layer' | 'all';

export const MIN_CELL_SIZE = 8;
export const MAX_CELL_SIZE = 96;
export const DEFAULT_CELL_SIZE = 32;

export interface EditorState {
  readonly map: GridMap;
  readonly history: History;
  readonly selection: Selection;
  readonly tool: Tool;
  readonly layer: LayerId;
  /** Current background and text colors. */
  readonly colors: Readonly<Record<PaintTarget, Color>>;
  readonly paintTarget: PaintTarget;
  readonly eraseScope: EraseScope;
  /** How the select tool combines; held modifier keys override it. */
  readonly selectionMode: SelectionMode;
  readonly text: string;
  readonly brushSize: number;
  readonly view: View;
}

export type EditorAction =
  /** Apply an edit, if anything changed, and move the selection along with it. */
  | {
      readonly type: 'execute';
      readonly command: Command | null;
      readonly selection?: Selection;
    }
  | { readonly type: 'undo' }
  | { readonly type: 'redo' }
  | { readonly type: 'setSelection'; readonly selection: Selection }
  | { readonly type: 'setTool'; readonly tool: Tool }
  | { readonly type: 'setLayer'; readonly layer: LayerId }
  | { readonly type: 'setColor'; readonly target: PaintTarget; readonly color: Color }
  | { readonly type: 'setPaintTarget'; readonly target: PaintTarget }
  | { readonly type: 'setEraseScope'; readonly scope: EraseScope }
  | { readonly type: 'setSelectionMode'; readonly mode: SelectionMode }
  | { readonly type: 'setText'; readonly text: string }
  | { readonly type: 'setBrushSize'; readonly size: number }
  | { readonly type: 'setView'; readonly view: View };

/** On touch screens, start with the pan tool so that scrolling around does not draw by accident. */
export const createEditorState = (map: GridMap, isTouch: boolean): EditorState => ({
  map,
  history: emptyHistory,
  selection: emptySelection,
  tool: isTouch ? 'pan' : 'brush',
  layer: 'terrain',
  colors: { bg: PALETTE[1]!, fg: PALETTE[0]! },
  paintTarget: 'bg',
  eraseScope: 'layer',
  selectionMode: 'replace',
  text: '',
  brushSize: 1,
  view: { cellSize: DEFAULT_CELL_SIZE, x: 16, y: 16 },
});

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const editorReducer = (state: EditorState, action: EditorAction): EditorState => {
  switch (action.type) {
    case 'execute': {
      const selection = action.selection ?? state.selection;
      if (action.command == null) return { ...state, selection };
      return { ...state, ...execute(state.map, state.history, action.command), selection };
    }
    case 'undo':
    case 'redo': {
      const edited = (action.type === 'undo' ? undo : redo)(state.map, state.history);
      return edited == null ? state : { ...state, ...edited };
    }
    case 'setSelection':
      return { ...state, selection: action.selection };
    case 'setTool':
      return { ...state, tool: action.tool };
    case 'setLayer':
      return { ...state, layer: action.layer };
    case 'setColor':
      return { ...state, colors: { ...state.colors, [action.target]: action.color } };
    case 'setPaintTarget':
      return { ...state, paintTarget: action.target };
    case 'setEraseScope':
      return { ...state, eraseScope: action.scope };
    case 'setSelectionMode':
      return { ...state, selectionMode: action.mode };
    case 'setText':
      return { ...state, text: action.text };
    case 'setBrushSize':
      return { ...state, brushSize: clamp(action.size, MIN_BRUSH_SIZE, MAX_BRUSH_SIZE) };
    case 'setView':
      return { ...state, view: action.view };
  }
};

/** Zoom by a factor while keeping the point `(px, py)` of the viewport in place. */
export const zoomView = (view: View, factor: number, px: number, py: number): View => {
  const cellSize = clamp(view.cellSize * factor, MIN_CELL_SIZE, MAX_CELL_SIZE);
  const ratio = cellSize / view.cellSize;
  return { cellSize, x: px - (px - view.x) * ratio, y: py - (py - view.y) * ratio };
};

/** Fit the whole map into a viewport, with some margin. */
export const fitView = (map: GridMap, width: number, height: number): View => {
  const margin = 16;
  const layout = layoutFor(map);
  const unit = layout.mapSize(map, 1);
  const cellSize = clamp(
    Math.floor(Math.min((width - margin * 2) / unit.width, (height - margin * 2) / unit.height)),
    MIN_CELL_SIZE,
    MAX_CELL_SIZE,
  );
  const size = layout.mapSize(map, cellSize);
  return {
    cellSize,
    x: Math.round((width - size.width) / 2),
    y: Math.round((height - size.height) / 2),
  };
};
