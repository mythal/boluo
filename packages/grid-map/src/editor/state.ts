import { type Command } from '../command';
import type { WallStyle } from '../boxDrawing';
import { type Facing } from '../facing';
import { type GridKind } from '../geometry';
import { type CommandAllowed, type History, emptyHistory, peekRedo, peekUndo } from '../history';
import { type LogActor, appendGmModeLog, appendUnmaskLog } from '../log';
import {
  type Color,
  type GridMap,
  type Layer,
  type LayerId,
  type Point,
  cellKey,
  defaultLayerOf,
  findLayer,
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
import { type GridMapSnapshot, type GridMapStore } from '../store';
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

export interface SelectionGeometry {
  readonly grid: GridKind;
  readonly width: number;
  readonly height: number;
}

export interface EditorUiState {
  readonly selection: Selection;
  readonly selectionGeometry: SelectionGeometry;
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

/** What the editor shows: its own state made valid for the current map. */
export interface EditorState extends Omit<EditorUiState, 'selectionGeometry'> {
  readonly map: GridMap;
  readonly history: History;
}

export type EditAction =
  | {
      readonly type: 'execute';
      readonly base: GridMap;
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

export const unmaskedPoints = (prev: GridMap, next: GridMap, command: Command): Point[] => {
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

const selectionGeometryOf = (map: GridMap): SelectionGeometry => ({
  grid: map.grid,
  width: map.width,
  height: map.height,
});

const sameSelectionGeometry = (map: GridMap, geometry: SelectionGeometry): boolean =>
  map.grid === geometry.grid && map.width === geometry.width && map.height === geometry.height;

export const createEditorUiState = (map: GridMap, initialLayer?: LayerId): EditorUiState => ({
  selection: emptySelection,
  selectionGeometry: selectionGeometryOf(map),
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

const validSelection = (ui: EditorUiState, map: GridMap): Selection =>
  ui.selection.size > 0 && !sameSelectionGeometry(map, ui.selectionGeometry)
    ? emptySelection
    : ui.selection;

export const deriveEditorState = (
  ui: EditorUiState,
  { map, history }: GridMapSnapshot,
  gmMode = ui.gmMode,
): EditorState => ({
  ...ui,
  map,
  history,
  gmMode,
  selection: validSelection(ui, map),
  layer: ensureValidLayer(map, ui.layer, gmMode),
  hoveredLayer: ensureValidHover(map, ui.hoveredLayer, gmMode),
});

export const syncUiForView = (
  ui: EditorUiState,
  map: GridMap,
  allowGmMode: boolean,
): EditorUiState => {
  const clearSelection = validSelection(ui, map) !== ui.selection;
  const exitGm = !allowGmMode && ui.gmMode;
  if (!clearSelection && !exitGm) return ui;
  const gmMode = exitGm ? false : ui.gmMode;
  return {
    ...ui,
    ...(clearSelection && {
      selection: emptySelection,
      selectionGeometry: selectionGeometryOf(map),
    }),
    ...(exitGm && {
      gmMode,
      layer: ensureValidLayer(map, ui.layer, gmMode),
      hoveredLayer: ensureValidHover(map, ui.hoveredLayer, gmMode),
    }),
  };
};

export const createEditorState = (map: GridMap, initialLayer?: LayerId): EditorState =>
  deriveEditorState(createEditorUiState(map, initialLayer), {
    map,
    history: emptyHistory,
    isLocked: false,
  });

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const unhideEditedLayers = (
  hiddenLayers: ReadonlySet<LayerId>,
  command: Command,
  requestedLayer: LayerId | undefined,
  resolvedLayer: LayerId,
): ReadonlySet<LayerId> => {
  if (hiddenLayers.size === 0) return hiddenLayers;
  const unhideTarget = requestedLayer != null && hiddenLayers.has(resolvedLayer);
  const editedHidden = command.changes.some((change) => hiddenLayers.has(change.layer));
  if (!editedHidden && !unhideTarget) return hiddenLayers;
  const nextHidden = new Set(hiddenLayers);
  for (const change of command.changes) nextHidden.delete(change.layer);
  if (unhideTarget) nextHidden.delete(resolvedLayer);
  return nextHidden;
};

const switchTool = (ui: EditorUiState, tool: Tool): EditorUiState => {
  if (ui.tool === tool) return ui;
  const paintTarget = tool === 'text' ? 'fg' : tool === 'brush' ? 'bg' : ui.paintTarget;
  return { ...ui, tool, paintTarget };
};

export type UiEditorAction = Exclude<EditorAction, { type: 'edit' }>;

export const editorUiReducer = (
  ui: EditorUiState,
  map: GridMap,
  action: UiEditorAction,
  effectiveGmMode = ui.gmMode,
): EditorUiState => {
  switch (action.type) {
    case 'setGmMode': {
      if (ui.gmMode === action.gmMode) return ui;
      const gmMode = action.gmMode;
      const layer = ensureValidLayer(map, ui.layer, gmMode);
      const hoveredLayer = ensureValidHover(map, ui.hoveredLayer, gmMode);
      return { ...ui, gmMode, layer, hoveredLayer };
    }
    case 'setSelection':
      return { ...ui, selection: action.selection, selectionGeometry: selectionGeometryOf(map) };
    case 'setTool':
      return switchTool(ui, action.tool);
    case 'setLaserMode':
      return { ...ui, laserMode: action.mode };
    case 'setLaserConeAngle':
      return { ...ui, laserConeAngle: clamp(action.angle, MIN_CONE_ANGLE, MAX_CONE_ANGLE) };
    case 'setLayer': {
      const target = findLayer(map, action.layer);
      if (target == null || !isLayerViewable(target, effectiveGmMode)) return ui;
      if (!ui.hiddenLayers.has(action.layer)) return { ...ui, layer: action.layer };
      const hiddenLayers = new Set(ui.hiddenLayers);
      hiddenLayers.delete(action.layer);
      return { ...ui, layer: action.layer, hiddenLayers };
    }
    case 'toggleLayerVisibility': {
      const target = findLayer(map, action.layer);
      if (target != null && !canHideLayer(target, effectiveGmMode)) return ui;
      const hiddenLayers = new Set(ui.hiddenLayers);
      if (hiddenLayers.has(action.layer)) hiddenLayers.delete(action.layer);
      else hiddenLayers.add(action.layer);
      return { ...ui, hiddenLayers };
    }
    case 'showAllLayers':
      return ui.hiddenLayers.size === 0 ? ui : { ...ui, hiddenLayers: emptyHiddenLayers };
    case 'setHoveredLayer':
      return action.layer === ui.hoveredLayer ? ui : { ...ui, hoveredLayer: action.layer };
    case 'setColor':
      return { ...ui, colors: { ...ui.colors, [action.target]: action.color } };
    case 'setPaintTarget':
      return { ...ui, paintTarget: action.target };
    case 'setSelectionMode':
      return { ...ui, selectionMode: action.mode };
    case 'setTextMode':
      return ui.tool === 'text' && ui.textMode === action.mode
        ? ui
        : { ...switchTool(ui, 'text'), textMode: action.mode, paintTarget: 'fg' };
    case 'setWallStyle':
      return { ...ui, wallStyle: action.style };
    case 'setWallOperation':
      return { ...ui, wallOperation: action.operation };
    case 'setText':
      return { ...ui, text: action.text };
    case 'setFacing':
      return {
        ...switchTool(ui, 'text'),
        textMode: 'text',
        paintTarget: 'fg',
        text: setCellFacing(ui.text, action.facing, map.grid),
      };
    case 'setBadge':
      return { ...ui, badge: action.badge };
    case 'incrementBadge': {
      const badge = nextBadge(ui.badge);
      return badge == null ? ui : { ...ui, badge };
    }
    case 'pickSymbol': {
      if (action.target === 'badge') {
        return { ...switchTool(ui, 'text'), textMode: 'text', badge: action.symbol };
      }
      const currentFacing = splitCellText(ui.text, map.grid).facing;
      const value =
        currentFacing != null
          ? setCellFacing(action.symbol, currentFacing, map.grid)
          : isSingleEmoji(action.symbol)
            ? `${action.symbol} `
            : action.symbol;
      return { ...switchTool(ui, 'text'), textMode: 'text', text: value };
    }
    case 'rememberColor':
      return {
        ...ui,
        recentColors: remember(ui.recentColors, action.color, RECENT_COLOR_LIMIT),
      };
    case 'setMoveLayerMode':
      return { ...ui, moveLayerMode: action.mode };
    case 'setCoordinates':
      return { ...ui, coordinates: action.mode };
    case 'setBrushShape':
      return { ...ui, brushShape: action.shape };
    case 'setBrushSize':
      return { ...ui, brushSize: clamp(action.size, MIN_BRUSH_SIZE, MAX_BRUSH_SIZE) };
  }
};

export interface EditorCapabilities {
  readonly effectiveReadOnly: boolean;
  readonly canViewGm: boolean;
  readonly effectiveGmMode: boolean;
  readonly canResize: boolean;
}

export const resolveEditorCapabilities = (
  store: Pick<GridMapStore, 'writable'>,
  snapshot: Pick<GridMapSnapshot, 'isLocked'>,
  readOnly: boolean,
  canViewGmProp: boolean | undefined,
  uiGmMode: boolean,
): EditorCapabilities => {
  const effectiveReadOnly = !store.writable || snapshot.isLocked || readOnly;
  const canViewGm = canViewGmProp ?? !effectiveReadOnly;
  const effectiveGmMode = canViewGm && uiGmMode;
  return {
    effectiveReadOnly,
    canViewGm,
    effectiveGmMode,
    canResize: !effectiveReadOnly && effectiveGmMode,
  };
};

export interface RunEditorActionOptions {
  readonly ui: EditorUiState;
  readonly store: GridMapStore;
  readonly action: EditorAction;
  readonly readOnly: boolean;
  readonly canViewGm?: boolean;
  readonly gmMode: boolean;
  readonly actor: LogActor;
}

export const runEditorAction = ({
  ui,
  store,
  action,
  readOnly,
  canViewGm,
  gmMode,
  actor,
}: RunEditorActionOptions): EditorUiState => {
  const snapshot = store.getSnapshot();
  const effectiveReadOnly = !store.writable || snapshot.isLocked || readOnly;
  const allowGm = canViewGm ?? !effectiveReadOnly;
  const currentMap = snapshot.map;

  if (action.type !== 'edit') {
    if (action.type === 'setGmMode' && action.gmMode && (!allowGm || effectiveReadOnly)) {
      return ui;
    }
    const nextUi = editorUiReducer(ui, currentMap, action, gmMode);
    if (nextUi === ui) return ui;
    if (nextUi.gmMode && !ui.gmMode && store.writable && !effectiveReadOnly) {
      store.appendLog(appendGmModeLog(currentMap.log, actor).entry, true);
    }
    return nextUi;
  }

  if (effectiveReadOnly || !store.writable) return ui;
  const { edit } = action;
  const logUnmasked = (prevMap: GridMap, nextMap: GridMap, command: Command) => {
    if (gmMode) return;
    const unmasked = unmaskedPoints(prevMap, nextMap, command);
    if (unmasked.length === 0) return;
    const appended = appendUnmaskLog(nextMap.log, actor, unmasked);
    if (appended != null) store.appendLog(appended.entry, false);
  };

  switch (edit.type) {
    case 'execute': {
      if (edit.base !== currentMap) return ui;
      const nextSelection = edit.selection ?? validSelection(ui, currentMap);
      const requestedLayer = edit.layer;
      if (edit.command == null) {
        if (nextSelection === ui.selection && requestedLayer == null) return ui;
        return {
          ...ui,
          selection: nextSelection,
          selectionGeometry: selectionGeometryOf(currentMap),
          layer:
            requestedLayer != null
              ? ensureValidLayer(currentMap, requestedLayer, gmMode)
              : ui.layer,
        };
      }
      if (!canApplyCommandInView(currentMap, edit.command, gmMode)) return ui;
      const applied = store.execute(edit.base, edit.command);
      if (applied == null) return ui;
      const nextMap = store.getSnapshot().map;
      const layer = ensureValidLayer(nextMap, requestedLayer ?? ui.layer, gmMode);
      const hiddenLayers = unhideEditedLayers(ui.hiddenLayers, applied, requestedLayer, layer);
      const hoveredLayer = ensureValidHover(nextMap, ui.hoveredLayer, gmMode);
      logUnmasked(currentMap, nextMap, applied);
      return {
        ...ui,
        selection: nextSelection,
        selectionGeometry: selectionGeometryOf(nextMap),
        layer,
        hoveredLayer,
        hiddenLayers,
      };
    }
    case 'commitStroke': {
      const command = strokeCommand(currentMap, edit.trace, gmMode);
      if (command == null || !canApplyCommandInView(currentMap, command, gmMode)) return ui;
      const applied = store.execute(currentMap, command);
      if (applied == null) return ui;
      const nextMap = store.getSnapshot().map;
      const layer = ensureValidLayer(nextMap, ui.layer, gmMode);
      const hiddenLayers = unhideEditedLayers(ui.hiddenLayers, applied, undefined, layer);
      const hoveredLayer = ensureValidHover(nextMap, ui.hoveredLayer, gmMode);
      const recentSymbols = edit.symbols.reduce(
        (recent, symbol) => remember(recent, symbol, RECENT_SYMBOL_LIMIT),
        ui.recentSymbols,
      );
      logUnmasked(currentMap, nextMap, applied);
      return {
        ...ui,
        layer,
        hoveredLayer,
        hiddenLayers,
        recentSymbols,
      };
    }
    case 'undo':
    case 'redo': {
      const applied =
        edit.type === 'undo'
          ? store.undo(allowedInView(gmMode))
          : store.redo(allowedInView(gmMode));
      if (applied == null) return ui;
      const nextMap = store.getSnapshot().map;
      logUnmasked(currentMap, nextMap, applied);
      return {
        ...ui,
        layer: ensureValidLayer(nextMap, ui.layer, gmMode),
        hoveredLayer: null,
      };
    }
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
