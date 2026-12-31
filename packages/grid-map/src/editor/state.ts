import { type Command } from '../command';
import type { WallStyle } from '../boxDrawing';
import { type Facing } from '../facing';
import {
  type CommandAllowed,
  type History,
  type HistoryEdit,
  emptyHistory,
  execute,
  peekRedo,
  peekUndo,
  redo,
  undo,
} from '../history';
import {
  type Color,
  type GridMap,
  type Layer,
  type LayerId,
  type Point,
  cellKey,
  defaultLayerOf,
  findLayer,
  gridMapEquals,
  highestMaskIndex,
  isLayerViewable,
  isMaskedAbove,
  viewableLayers,
} from '../model';
import { type BrushShape, MAX_BRUSH_SIZE, MIN_BRUSH_SIZE } from '../operations';
import { type SymbolTarget, presetColor } from '../presets';
import {
  type Selection,
  type SelectionMode,
  emptySelection,
  selectionModeFromModifiers,
} from '../selection';
import { isSingleEmoji, nextBadge, setCellFacing, splitCellText } from '../text';
import type { LaserMode } from './laser';
import { DEFAULT_CONE_ANGLE, MAX_CONE_ANGLE, MIN_CONE_ANGLE } from './laserCoverage';
import { type Size, layoutFor } from './layout';
import { type StrokeTrace, strokeCommand } from './stroke';
import type { WallOperation } from './wall';

export const TOOLS = [
  'brush',
  'text',
  'eraser',
  'select',
  'move',
  'picker',
  'pan',
  'laser',
] as const;

export type Tool = (typeof TOOLS)[number];

export const VIEW_TOOLS = ['pan', 'laser'] as const;

export type ViewTool = (typeof VIEW_TOOLS)[number];

export const isViewTool = (tool: Tool): tool is ViewTool =>
  (VIEW_TOOLS as readonly Tool[]).includes(tool);

export const effectiveTool = (state: Pick<EditorState, 'tool'>, readOnly: boolean): Tool =>
  readOnly ? (isViewTool(state.tool) ? state.tool : 'pan') : state.tool;

export const TOOL_SHORTCUTS: Readonly<Record<Tool, string>> = {
  brush: 'B',
  text: 'T',
  eraser: 'E',
  select: 'R',
  move: 'M',
  picker: 'O',
  pan: 'H',
  laser: 'L',
};

export interface Modifiers {
  readonly shift: boolean;
  readonly alt: boolean;
  /** Ctrl, or ⌘ on Apple platforms. */
  readonly ctrl: boolean;
}

export const noModifiers: Modifiers = { shift: false, alt: false, ctrl: false };

export const effectivePaintTarget = (
  state: EditorState,
  { shift }: Pick<Modifiers, 'shift'>,
): PaintTarget => (shift ? otherTarget(state.paintTarget) : state.paintTarget);

const emptyHiddenLayers: ReadonlySet<LayerId> = new Set();

export const canHideLayer = (layer: Layer, gmMode: boolean): boolean =>
  gmMode || layer.kind !== 'mask';

export const isLayerHidden = (
  { hiddenLayers, gmMode }: Pick<EditorState, 'hiddenLayers' | 'gmMode'>,
  layer: Layer,
): boolean => hiddenLayers.has(layer.id) && canHideLayer(layer, gmMode);

export const visibleLayers = (
  map: GridMap,
  hiddenLayers: ReadonlySet<LayerId>,
  gmMode = false,
): readonly Layer[] => {
  const viewable = viewableLayers(map, gmMode);
  if (hiddenLayers.size === 0) return viewable;
  return viewable.filter((layer) => !isLayerHidden({ hiddenLayers, gmMode }, layer));
};

export const effectiveSelectionMode = (
  state: EditorState,
  { shift, alt }: Modifiers,
): SelectionMode => (shift || alt ? selectionModeFromModifiers(shift, alt) : state.selectionMode);

export interface View {
  readonly cellSize: number;
  /** Position of the map's top-left corner in the viewport. */
  readonly x: number;
  readonly y: number;
}

/**
 * When layers other than the focused one slide aside: never, while editing and right after
 * switching layers, or all the time.
 */
export type LayerShiftMode = 'off' | 'editing' | 'always';
export const DEFAULT_LAYER_SHIFT: LayerShiftMode = 'off';

export type PaintTarget = 'bg' | 'fg';

export type CoordinateDisplay = 'hover' | 'axes';

export const MOVE_LAYER_MODES = ['auto', 'current', 'all'] as const;

export type MoveLayerMode = (typeof MOVE_LAYER_MODES)[number];

export type TextMode = 'text' | 'wall';

export const textMode = (state: EditorState): TextMode => state.textMode;

export const otherTarget = (target: PaintTarget): PaintTarget => (target === 'bg' ? 'fg' : 'bg');

export const RECENT_SYMBOL_LIMIT = 14;
export const RECENT_COLOR_LIMIT = 7;

const remember = <T>(list: readonly T[], item: T, limit: number): readonly T[] =>
  [item, ...list.filter((other) => other !== item)].slice(0, limit);

export const MIN_CELL_SIZE = 8;
export const MAX_CELL_SIZE = 96;
export const DEFAULT_CELL_SIZE = 32;
export const DEFAULT_VIEW: View = { cellSize: DEFAULT_CELL_SIZE, x: 16, y: 16 };

export interface EditorState {
  readonly map: GridMap;
  readonly history: History;
  readonly mapRevision: MapRevision;
  readonly selection: Selection;
  readonly gmMode: boolean;
  readonly tool: Tool;
  readonly laserMode: LaserMode;
  readonly laserConeAngle: number;
  readonly layer: LayerId;
  readonly hiddenLayers: ReadonlySet<LayerId>;
  readonly hoveredLayer: LayerId | null;
  readonly colors: Readonly<Record<PaintTarget, Color>>;
  readonly paintTarget: PaintTarget;
  readonly selectionMode: SelectionMode;
  readonly textMode: TextMode;
  readonly wallStyle: WallStyle;
  readonly wallOperation: WallOperation;
  readonly text: string;
  readonly badge: string;
  readonly recentSymbols: readonly string[];
  readonly recentColors: readonly Color[];
  readonly brushShape: BrushShape;
  readonly brushSize: number;
  readonly moveLayerMode: MoveLayerMode;
  readonly coordinates: CoordinateDisplay;
}

export type MapRevision = number;

export const isStale = (revision: MapRevision, state: EditorState): boolean =>
  revision !== state.mapRevision;

export type EditAction =
  | {
      readonly type: 'execute';
      readonly revision: MapRevision;
      readonly command: Command | null;
      readonly selection?: Selection;
      readonly layer?: LayerId;
    }
  | {
      readonly type: 'commitStroke';
      readonly trace: StrokeTrace;
      /** The last symbol becomes the most recent. */
      readonly symbols: readonly string[];
    }
  | { readonly type: 'undo' }
  | { readonly type: 'redo' };

export type EditorAction =
  | { readonly type: 'edit'; readonly edit: EditAction }
  | { readonly type: 'replaceMap'; readonly map: GridMap; readonly history?: History }
  | { readonly type: 'setGmMode'; readonly gmMode: boolean }
  | { readonly type: 'setSelection'; readonly selection: Selection }
  | { readonly type: 'setTool'; readonly tool: Tool }
  | { readonly type: 'setLaserMode'; readonly mode: LaserMode }
  | { readonly type: 'setLaserConeAngle'; readonly angle: number }
  | { readonly type: 'setLayer'; readonly layer: LayerId }
  | { readonly type: 'toggleLayerVisibility'; readonly layer: LayerId }
  | { readonly type: 'showAllLayers' }
  | { readonly type: 'setHoveredLayer'; readonly layer: LayerId | null }
  | { readonly type: 'setColor'; readonly target: PaintTarget; readonly color: Color }
  | { readonly type: 'setPaintTarget'; readonly target: PaintTarget }
  | { readonly type: 'setSelectionMode'; readonly mode: SelectionMode }
  | { readonly type: 'setTextMode'; readonly mode: TextMode }
  | { readonly type: 'setWallStyle'; readonly style: WallStyle }
  | { readonly type: 'setWallOperation'; readonly operation: WallOperation }
  | { readonly type: 'setText'; readonly text: string }
  | { readonly type: 'setFacing'; readonly facing: Facing | null }
  | { readonly type: 'setBadge'; readonly badge: string }
  | { readonly type: 'incrementBadge' }
  | { readonly type: 'pickSymbol'; readonly symbol: string; readonly target: SymbolTarget }
  | { readonly type: 'rememberColor'; readonly color: Color }
  | { readonly type: 'setBrushShape'; readonly shape: BrushShape }
  | { readonly type: 'setBrushSize'; readonly size: number }
  | { readonly type: 'setMoveLayerMode'; readonly mode: MoveLayerMode }
  | { readonly type: 'setCoordinates'; readonly mode: CoordinateDisplay };

const ensureValidLayer = (map: GridMap, current: LayerId, gmMode: boolean): LayerId => {
  const layer = findLayer(map, current);
  if (layer != null && isLayerViewable(layer, gmMode)) return current;
  return defaultLayerOf(map, gmMode).id;
};

const ensureValidHover = (
  map: GridMap,
  hovered: LayerId | null,
  gmMode: boolean,
): LayerId | null => {
  const layer = hovered == null ? null : findLayer(map, hovered);
  return layer != null && isLayerViewable(layer, gmMode) ? hovered : null;
};

export const canApplyCommandInView = (map: GridMap, command: Command, gmMode: boolean): boolean => {
  if (gmMode) return true;
  if (command.layerOp != null) return false;
  for (const change of command.changes) {
    const layer = findLayer(map, change.layer);
    if (layer == null || !isLayerViewable(layer, false)) return false;
    if (isMaskedAbove(map.layers, change.layer, change.x, change.y, false)) return false;
  }
  return true;
};

export const allowedInView =
  (gmMode: boolean): CommandAllowed =>
  (map, command) =>
    canApplyCommandInView(map, command, gmMode);

export const nextUndoCommand = (
  state: Pick<EditorState, 'map' | 'history' | 'gmMode'>,
): Command | null => peekUndo(state.map, state.history, allowedInView(state.gmMode));

export const nextRedoCommand = (
  state: Pick<EditorState, 'map' | 'history' | 'gmMode'>,
): Command | null => peekRedo(state.map, state.history, allowedInView(state.gmMode));

const unmaskedPoints = (prev: GridMap, next: GridMap, command: Command): Point[] => {
  if (command.changes.length === 0) return [];
  const seen = new Set<string>();
  const points: Point[] = [];
  for (const { x, y } of command.changes) {
    const key = cellKey(x, y);
    if (seen.has(key)) continue;
    seen.add(key);
    if (highestMaskIndex(next.layers, x, y) < highestMaskIndex(prev.layers, x, y)) {
      points.push({ x, y });
    }
  }
  return points;
};

export const createEditorState = (map: GridMap, initialLayer?: LayerId): EditorState => ({
  map,
  history: emptyHistory,
  mapRevision: 0,
  selection: emptySelection,
  gmMode: false,
  tool: 'pan',
  laserMode: 'freehand',
  laserConeAngle: DEFAULT_CONE_ANGLE,
  layer:
    initialLayer == null
      ? defaultLayerOf(map, false).id
      : ensureValidLayer(map, initialLayer, false),
  hiddenLayers: emptyHiddenLayers,
  hoveredLayer: null,
  colors: { bg: presetColor('gray'), fg: presetColor('charcoal') },
  paintTarget: 'bg',
  selectionMode: 'replace',
  textMode: 'text',
  wallStyle: 'light',
  wallOperation: 'draw',
  text: '',
  badge: '',
  recentSymbols: [],
  recentColors: [],
  brushShape: 'grid',
  brushSize: 1,
  moveLayerMode: 'auto',
  coordinates: 'hover',
});

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export interface EditResult {
  readonly state: EditorState;
  readonly command: Command | null;
  readonly unmasked: readonly Point[];
}

const NO_UNMASKED: readonly Point[] = [];

export const applyHistoryEdit = (state: EditorState, edited: HistoryEdit | null): EditResult => {
  if (edited == null) return { state, command: null, unmasked: NO_UNMASKED };
  const { command, map, history } = edited;
  if (command == null) {
    const next = history === state.history ? state : { ...state, history };
    return { state: next, command: null, unmasked: NO_UNMASKED };
  }
  return {
    state: {
      ...state,
      map,
      history,
      layer: ensureValidLayer(map, state.layer, state.gmMode),
      hoveredLayer: null,
      mapRevision: state.mapRevision + 1,
    },
    command,
    unmasked: state.gmMode ? NO_UNMASKED : unmaskedPoints(state.map, map, command),
  };
};

export const applyEdit = (state: EditorState, edit: EditAction): EditResult => {
  const unchanged = { state, command: null, unmasked: NO_UNMASKED };
  switch (edit.type) {
    case 'execute':
    case 'commitStroke': {
      if (edit.type === 'execute' && isStale(edit.revision, state)) return unchanged;
      const command =
        edit.type === 'execute' ? edit.command : strokeCommand(state.map, edit.trace, state.gmMode);
      const selection =
        edit.type === 'execute' ? (edit.selection ?? state.selection) : state.selection;
      const requestedLayer = edit.type === 'execute' ? edit.layer : undefined;
      if (command == null) {
        if (selection === state.selection && requestedLayer == null) return unchanged;
        return {
          state: {
            ...state,
            selection,
            layer:
              requestedLayer != null
                ? ensureValidLayer(state.map, requestedLayer, state.gmMode)
                : state.layer,
          },
          command: null,
          unmasked: NO_UNMASKED,
        };
      }
      if (!canApplyCommandInView(state.map, command, state.gmMode)) return unchanged;
      const edited = execute(state.map, state.history, command);
      const layer = ensureValidLayer(edited.map, requestedLayer ?? state.layer, state.gmMode);
      let { hiddenLayers } = state;
      if (hiddenLayers.size > 0) {
        const unhideTarget = requestedLayer != null && hiddenLayers.has(layer);
        const editedHidden = command.changes.some((change) => hiddenLayers.has(change.layer));
        if (editedHidden || unhideTarget) {
          const nextHidden = new Set(hiddenLayers);
          for (const change of command.changes) nextHidden.delete(change.layer);
          if (unhideTarget) nextHidden.delete(layer);
          hiddenLayers = nextHidden;
        }
      }
      const hoveredLayer = ensureValidHover(edited.map, state.hoveredLayer, state.gmMode);
      const unmasked = state.gmMode ? NO_UNMASKED : unmaskedPoints(state.map, edited.map, command);
      const next: EditorState = {
        ...state,
        ...edited,
        mapRevision: state.mapRevision + 1,
        selection,
        layer,
        hoveredLayer,
        hiddenLayers,
        recentSymbols:
          edit.type === 'commitStroke'
            ? edit.symbols.reduce(
                (recent, symbol) => remember(recent, symbol, RECENT_SYMBOL_LIMIT),
                state.recentSymbols,
              )
            : state.recentSymbols,
      };
      return { state: next, command, unmasked };
    }
    case 'undo':
    case 'redo':
      return applyHistoryEdit(
        state,
        (edit.type === 'undo' ? undo : redo)(state.map, state.history, allowedInView(state.gmMode)),
      );
  }
};

const switchTool = (state: EditorState, tool: Tool): EditorState => {
  if (state.tool === tool) return state;
  const paintTarget = tool === 'text' ? 'fg' : tool === 'brush' ? 'bg' : state.paintTarget;
  return { ...state, tool, paintTarget };
};

export const editorReducer = (
  state: EditorState,
  action: Exclude<EditorAction, { type: 'edit' }>,
): EditorState => {
  switch (action.type) {
    case 'replaceMap': {
      const resized =
        action.map.grid !== state.map.grid ||
        action.map.width !== state.map.width ||
        action.map.height !== state.map.height;
      const history = action.history ?? (resized ? emptyHistory : state.history);
      if (gridMapEquals(state.map, action.map)) {
        return history === state.history ? state : { ...state, history };
      }
      return {
        ...state,
        map: action.map,
        history,
        mapRevision: state.mapRevision + 1,
        layer: ensureValidLayer(action.map, state.layer, state.gmMode),
        hoveredLayer: ensureValidHover(action.map, state.hoveredLayer, state.gmMode),
        ...(resized && { selection: emptySelection }),
      };
    }
    case 'setGmMode': {
      if (state.gmMode === action.gmMode) return state;
      const gmMode = action.gmMode;
      const layer = ensureValidLayer(state.map, state.layer, gmMode);
      const hoveredLayer = ensureValidHover(state.map, state.hoveredLayer, gmMode);
      return { ...state, gmMode, layer, hoveredLayer };
    }
    case 'setSelection':
      return { ...state, selection: action.selection };
    case 'setTool':
      return switchTool(state, action.tool);
    case 'setLaserMode':
      return { ...state, laserMode: action.mode };
    case 'setLaserConeAngle':
      return { ...state, laserConeAngle: clamp(action.angle, MIN_CONE_ANGLE, MAX_CONE_ANGLE) };
    case 'setLayer': {
      const target = findLayer(state.map, action.layer);
      if (target == null || !isLayerViewable(target, state.gmMode)) return state;
      if (!state.hiddenLayers.has(action.layer)) return { ...state, layer: action.layer };
      const hiddenLayers = new Set(state.hiddenLayers);
      hiddenLayers.delete(action.layer);
      return { ...state, layer: action.layer, hiddenLayers };
    }
    case 'toggleLayerVisibility': {
      const target = findLayer(state.map, action.layer);
      if (target != null && !canHideLayer(target, state.gmMode)) return state;
      const hiddenLayers = new Set(state.hiddenLayers);
      if (hiddenLayers.has(action.layer)) hiddenLayers.delete(action.layer);
      else hiddenLayers.add(action.layer);
      return { ...state, hiddenLayers };
    }
    case 'showAllLayers':
      return state.hiddenLayers.size === 0 ? state : { ...state, hiddenLayers: emptyHiddenLayers };
    case 'setHoveredLayer':
      return action.layer === state.hoveredLayer ? state : { ...state, hoveredLayer: action.layer };
    case 'setColor':
      return { ...state, colors: { ...state.colors, [action.target]: action.color } };
    case 'setPaintTarget':
      return { ...state, paintTarget: action.target };
    case 'setSelectionMode':
      return { ...state, selectionMode: action.mode };
    case 'setTextMode':
      return state.tool === 'text' && state.textMode === action.mode
        ? state
        : { ...switchTool(state, 'text'), textMode: action.mode, paintTarget: 'fg' };
    case 'setWallStyle':
      return { ...state, wallStyle: action.style };
    case 'setWallOperation':
      return { ...state, wallOperation: action.operation };
    case 'setText':
      return { ...state, text: action.text };
    case 'setFacing':
      return {
        ...switchTool(state, 'text'),
        textMode: 'text',
        paintTarget: 'fg',
        text: setCellFacing(state.text, action.facing, state.map.grid),
      };
    case 'setBadge':
      return { ...state, badge: action.badge };
    case 'incrementBadge': {
      const badge = nextBadge(state.badge);
      return badge == null ? state : { ...state, badge };
    }
    case 'pickSymbol': {
      if (action.target === 'badge') {
        return { ...switchTool(state, 'text'), textMode: 'text', badge: action.symbol };
      }
      const currentFacing = splitCellText(state.text, state.map.grid).facing;
      const value =
        currentFacing != null
          ? setCellFacing(action.symbol, currentFacing, state.map.grid)
          : isSingleEmoji(action.symbol)
            ? `${action.symbol} `
            : action.symbol;
      return { ...switchTool(state, 'text'), textMode: 'text', text: value };
    }
    case 'rememberColor':
      return {
        ...state,
        recentColors: remember(state.recentColors, action.color, RECENT_COLOR_LIMIT),
      };
    case 'setMoveLayerMode':
      return { ...state, moveLayerMode: action.mode };
    case 'setCoordinates':
      return { ...state, coordinates: action.mode };
    case 'setBrushShape':
      return { ...state, brushShape: action.shape };
    case 'setBrushSize':
      return { ...state, brushSize: clamp(action.size, MIN_BRUSH_SIZE, MAX_BRUSH_SIZE) };
  }
};

export const zoomView = (view: View, factor: number, px: number, py: number): View => {
  const cellSize = clamp(view.cellSize * factor, MIN_CELL_SIZE, MAX_CELL_SIZE);
  const ratio = cellSize / view.cellSize;
  return { cellSize, x: px - (px - view.x) * ratio, y: py - (py - view.y) * ratio };
};

export interface Area {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface SafeInsets {
  readonly top: number;
  readonly left: number;
}

export const NO_SAFE_INSETS: SafeInsets = { top: 0, left: 0 };

export const fitView = (map: GridMap, area: Area, header?: Size): View => {
  const margin = 16;
  const headerW = header?.width ?? 0;
  const headerH = header?.height ?? 0;
  const layout = layoutFor(map);
  const unit = layout.mapSize(map, 1);
  const cellSize = clamp(
    Math.floor(
      Math.min(
        (area.width - margin * 2 - headerW) / unit.width,
        (area.height - margin * 2 - headerH) / unit.height,
      ),
    ),
    MIN_CELL_SIZE,
    MAX_CELL_SIZE,
  );
  const size = layout.mapSize(map, cellSize);
  return {
    cellSize,
    x: Math.round(area.x + (area.width - headerW - size.width) / 2 + headerW),
    y: Math.round(area.y + (area.height - headerH - size.height) / 2 + headerH),
  };
};
