import { type Facing } from './facing';
import { type GridKind } from './geometry';
import { type MapLogEntry, logEquals } from './log';
import { isSingleEmoji, setCellFacing, sliceSafeUtf16, splitCellText } from './text';

export const PRESET_LAYERS = ['terrain', 'object', 'effect', 'creature', 'overlay'] as const;

export type PresetLayer = (typeof PRESET_LAYERS)[number];

export const DEFAULT_PRESET_LAYERS = [
  'terrain',
  'object',
  'creature',
] as const satisfies readonly PresetLayer[];

// Most people open a map to place and move tokens.
const STARTING_PRESET_LAYER: (typeof DEFAULT_PRESET_LAYERS)[number] = 'creature';

export const LAYER_KINDS = ['normal', 'draft', 'mask'] as const;

export type LayerKind = (typeof LAYER_KINDS)[number];

export const LAYER_ICONS = [
  'layers',
  'mountain',
  'wall',
  'package',
  'sparkles',
  'paw',
  'users',
  'flag',
  'cloud',
  'mask',
  'scroll',
  'key',
  'alert',
  'sun',
] as const;

export type LayerIcon = (typeof LAYER_ICONS)[number];

export const MAX_LAYERS = 20;
export const MAX_CUSTOM_LAYER_NAME_LENGTH = 32;
export const MAX_LAYER_DESCRIPTION_LENGTH = 200;
export const DEFAULT_MASK_COLOR: Color = '#9ca3af';

export type LayerId = string;

export type LayerName =
  | { readonly kind: 'preset'; readonly preset: PresetLayer }
  | { readonly kind: 'custom'; readonly text: string };

/** A color in `#rrggbb` form. */
export type Color = string;

export interface Cell {
  readonly text: string;
  readonly badge: string;
  /** `null` means the default text color. Always `null` when `text` is empty or an emoji. */
  readonly fg: Color | null;
  readonly bg: Color | null;
}

export type CellKey = string;

export type LayerCells = Readonly<Record<CellKey, Cell>>;

export interface Layer {
  readonly id: LayerId;
  readonly name: LayerName;
  readonly kind: LayerKind;
  readonly icon: LayerIcon | null;
  readonly description: string;
  readonly cells: LayerCells;
}

export interface GridMap {
  readonly grid: GridKind;
  readonly width: number;
  readonly height: number;
  /** Bottom to top. Ids are unique, and there is at least one non-draft layer. */
  readonly layers: readonly Layer[];
  /** May name a removed layer, so that undoing the removal restores it. */
  readonly defaultLayer: LayerId | null;
  readonly log: readonly MapLogEntry[];
}

export type MapDimensions = Pick<GridMap, 'width' | 'height'>;

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface CellRange {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export const MAX_MAP_SIZE = 100;

export const isValidMapDimension = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_MAP_SIZE;

export const cellKey = (x: number, y: number): CellKey => `${x},${y}`;

export const parseCellKey = (key: CellKey): Point => {
  const comma = key.indexOf(',');
  return { x: Number(key.slice(0, comma)), y: Number(key.slice(comma + 1)) };
};

export const hasNonDraftLayer = (layers: readonly Layer[]): boolean =>
  layers.some((layer) => layer.kind !== 'draft');

export const createGridMap = (
  width: number,
  height: number,
  grid: GridKind = 'square',
): GridMap => {
  if (!isValidMapDimension(width) || !isValidMapDimension(height)) {
    throw new RangeError(`Invalid map size: ${width}x${height}`);
  }
  const layers = DEFAULT_PRESET_LAYERS.map((preset): Layer => ({
    id: preset,
    name: { kind: 'preset', preset },
    kind: 'normal',
    icon: null,
    description: '',
    cells: {},
  }));
  return { grid, width, height, layers, defaultLayer: STARTING_PRESET_LAYER, log: [] };
};

export const isInside = (map: MapDimensions, x: number, y: number): boolean =>
  x >= 0 && y >= 0 && x < map.width && y < map.height;

/** Moves cells and drops those which end up outside of `size`. */
export const shiftCells = (
  cells: Readonly<Record<CellKey, Cell>>,
  dx: number,
  dy: number,
  size: MapDimensions,
): Record<CellKey, Cell> => {
  const shifted: Record<CellKey, Cell> = {};
  for (const [key, cell] of Object.entries(cells)) {
    const { x, y } = parseCellKey(key);
    if (isInside(size, x + dx, y + dy)) shifted[cellKey(x + dx, y + dy)] = cell;
  }
  return shifted;
};

export const clipCellRange = (map: MapDimensions, range: CellRange): CellRange => ({
  x0: Math.max(0, range.x0),
  y0: Math.max(0, range.y0),
  x1: Math.min(map.width - 1, range.x1),
  y1: Math.min(map.height - 1, range.y1),
});

export const canColorText = (text: string, grid: GridKind): boolean => {
  const { inline, facing } = splitCellText(text, grid);
  if (facing != null) return true;
  return inline !== '' && !isSingleEmoji(inline);
};

export const normalizeCell = (cell: Cell | null, grid: GridKind): Cell | null => {
  if (cell == null) return null;
  const colored = cell.fg == null || canColorText(cell.text, grid);
  const normalized = colored ? cell : { ...cell, fg: null };
  const empty = normalized.text === '' && normalized.badge === '' && normalized.bg == null;
  return empty && normalized.fg == null ? null : normalized;
};

/** Compares normalized cells. */
export const cellEquals = (a: Cell | null, b: Cell | null): boolean =>
  a == null || b == null
    ? a === b
    : a.text === b.text && a.badge === b.badge && a.fg === b.fg && a.bg === b.bg;

export const layerNameEquals = (a: LayerName, b: LayerName): boolean =>
  a.kind === 'preset'
    ? b.kind === 'preset' && a.preset === b.preset
    : b.kind === 'custom' && a.text === b.text;

export type LayerMeta = Pick<Layer, 'name' | 'kind' | 'icon' | 'description'>;

export type LayerMetaPatch = Partial<LayerMeta>;

export const layerMetaMatches = (layer: LayerMeta, patch: LayerMetaPatch): boolean =>
  (patch.name === undefined || layerNameEquals(layer.name, patch.name)) &&
  (patch.kind === undefined || layer.kind === patch.kind) &&
  (patch.icon === undefined || layer.icon === patch.icon) &&
  (patch.description === undefined || layer.description === patch.description);

export const layerMetaPatchEquals = (a: LayerMetaPatch, b: LayerMetaPatch): boolean =>
  (a.name === undefined
    ? b.name === undefined
    : b.name !== undefined && layerNameEquals(a.name, b.name)) &&
  a.kind === b.kind &&
  a.icon === b.icon &&
  a.description === b.description;

export const applyLayerMetaPatch = (layer: Layer, patch: LayerMetaPatch): Layer => ({
  ...layer,
  ...(patch.name !== undefined && { name: patch.name }),
  ...(patch.kind !== undefined && { kind: patch.kind }),
  ...(patch.icon !== undefined && { icon: patch.icon }),
  ...(patch.description !== undefined && { description: patch.description }),
});

export const snapshotLayerMeta = (layer: LayerMeta, patch: LayerMetaPatch): LayerMetaPatch => ({
  ...(patch.name !== undefined && { name: layer.name }),
  ...(patch.kind !== undefined && { kind: layer.kind }),
  ...(patch.icon !== undefined && { icon: layer.icon }),
  ...(patch.description !== undefined && { description: layer.description }),
});

export const normalizeLayerName = (name: LayerName): LayerName | null => {
  if (name.kind !== 'custom') return name;
  const text = sliceSafeUtf16(name.text.trim(), MAX_CUSTOM_LAYER_NAME_LENGTH).trim();
  return text === '' ? null : { kind: 'custom', text };
};

export const normalizeLayerDescription = (description: string): string =>
  sliceSafeUtf16(description.trim(), MAX_LAYER_DESCRIPTION_LENGTH).trim();

export const layerEquals = (a: Layer, b: Layer): boolean => {
  if (a === b) return true;
  if (a.id !== b.id || !layerMetaMatches(a, b)) return false;
  if (a.cells === b.cells) return true;
  const cells = Object.entries(a.cells);
  return (
    cells.length === Object.keys(b.cells).length &&
    cells.every(([key, cell]) => cellEquals(cell, b.cells[key] ?? null))
  );
};

export const gridMapEquals = (a: GridMap, b: GridMap): boolean =>
  a === b ||
  (a.grid === b.grid &&
    a.width === b.width &&
    a.height === b.height &&
    a.defaultLayer === b.defaultLayer &&
    a.layers.length === b.layers.length &&
    a.layers.every((layer, index) => {
      const other = b.layers[index];
      return other != null && layerEquals(layer, other);
    }) &&
    logEquals(a.log, b.log));

export const findLayer = (map: GridMap, id: LayerId): Layer | undefined =>
  map.layers.find((layer) => layer.id === id);

/** Never a mask while the viewer sees another layer: writing to a mask reveals what it covers. */
export const defaultLayerOf = (map: GridMap, gmMode = true): Layer => {
  const viewable = viewableLayers(map, gmMode);
  const startableLayers = withoutMasks(viewable);
  const layer =
    startableLayers.find(({ id }) => id === map.defaultLayer) ??
    startableLayers[0] ??
    viewable[0] ??
    map.layers[0];
  if (layer == null) throw new Error('A map has no layers');
  return layer;
};

export const getLayer = (map: GridMap, id: LayerId): Layer => {
  const layer = findLayer(map, id);
  if (layer == null) throw new Error(`No layer ${id}`);
  return layer;
};

export const getCell = (map: GridMap, layer: LayerId, x: number, y: number): Cell | null =>
  getLayer(map, layer).cells[cellKey(x, y)] ?? null;

export const isLayerViewable = (layer: Layer, gmMode: boolean): boolean =>
  gmMode || layer.kind !== 'draft';

export const viewableLayers = (map: GridMap, gmMode: boolean): readonly Layer[] =>
  gmMode ? map.layers : map.layers.filter((layer) => isLayerViewable(layer, gmMode));

export const withoutMasks = (layers: readonly Layer[]): readonly Layer[] =>
  layers.filter((layer) => layer.kind !== 'mask');

export const highestMaskIndex = (layers: readonly Layer[], x: number, y: number): number => {
  const key = cellKey(x, y);
  for (let i = layers.length - 1; i >= 0; i--) {
    const layer = layers[i]!;
    if (layer.kind === 'mask' && layer.cells[key] != null) return i;
  }
  return -1;
};

export const isMaskedAbove = (
  layers: readonly Layer[],
  layerId: LayerId,
  x: number,
  y: number,
  gmMode: boolean,
): boolean => {
  if (gmMode) return false;
  const index = layers.findIndex((layer) => layer.id === layerId);
  return index >= 0 && highestMaskIndex(layers, x, y) > index;
};

/** Removes what players cannot see: draft layers and cells beneath masks. */
export const withoutHiddenContent = (map: GridMap): GridMap => {
  const layers = viewableLayers(map, false);
  return {
    ...map,
    defaultLayer: layers.some((layer) => layer.id === map.defaultLayer) ? map.defaultLayer : null,
    layers: layers.map((layer, index) => ({
      ...layer,
      cells: Object.fromEntries(
        Object.entries(layer.cells).filter(([key]) => {
          const { x, y } = parseCellKey(key);
          return highestMaskIndex(layers, x, y) <= index;
        }),
      ),
    })),
  };
};

export const topmostLayerAt = (layers: readonly Layer[], x: number, y: number): Layer | null => {
  const key = cellKey(x, y);
  for (let i = layers.length - 1; i >= 0; i--) {
    const layer = layers[i]!;
    if (layer.cells[key] != null) return layer;
  }
  return null;
};

interface VisiblePart<T> {
  readonly value: T;
  readonly layer: LayerId;
}

export interface VisibleFacing {
  readonly facing: Facing;
  readonly fg: Color | null;
  readonly text: string;
}

export interface VisibleCellParts {
  readonly text: VisiblePart<Pick<Cell, 'text' | 'fg'>> | null;
  readonly facing: VisiblePart<VisibleFacing> | null;
  readonly badge: VisiblePart<string> | null;
  readonly bg: VisiblePart<Color> | null;
  readonly mask: LayerId | null;
}

export interface VisibleCellOptions {
  readonly stopAtMask?: boolean;
  readonly grid: GridKind;
}

export const getVisibleCellParts = (
  layers: readonly Layer[],
  x: number,
  y: number,
  options: VisibleCellOptions,
): VisibleCellParts | null => {
  const { stopAtMask = false, grid } = options;
  const key = cellKey(x, y);
  let text: VisibleCellParts['text'] = null;
  let facing: VisibleCellParts['facing'] = null;
  let badge: VisibleCellParts['badge'] = null;
  let bg: VisibleCellParts['bg'] = null;
  let mask: LayerId | null = null;
  for (let i = layers.length - 1; i >= 0; i--) {
    const { id: layer, kind, cells } = layers[i]!;
    const cell = cells[key];
    if (cell == null) continue;
    if (text == null) {
      // The first layer with inline text also covers badges and facings from layers below it.
      if (badge == null && cell.badge !== '') badge = { value: cell.badge, layer };
      if (cell.text !== '') {
        const parsed = splitCellText(cell.text, grid);
        if (facing == null && parsed.facing != null) {
          facing = { value: { facing: parsed.facing, fg: cell.fg, text: cell.text }, layer };
        }
        if (parsed.inline !== '') text = { value: cell, layer };
      }
    }
    if (bg == null && cell.bg != null) bg = { value: cell.bg, layer };
    if (stopAtMask && kind === 'mask') {
      mask = layer;
      if (bg == null) bg = { value: DEFAULT_MASK_COLOR, layer };
      break;
    }
    if (text != null && bg != null) break;
  }
  return text == null && facing == null && badge == null && bg == null && mask == null
    ? null
    : { text, facing, badge, bg, mask };
};

export const getVisibleCell = (
  layers: readonly Layer[],
  x: number,
  y: number,
  options: VisibleCellOptions,
): Cell | null => {
  const parts = getVisibleCellParts(layers, x, y, options);
  if (parts == null) return null;
  const { grid } = options;
  const text =
    parts.text != null
      ? setCellFacing(parts.text.value.text, parts.facing?.value.facing ?? null, grid)
      : (parts.facing?.value.text ?? '');
  const fg = parts.text?.value.fg ?? parts.facing?.value.fg ?? null;
  return {
    text,
    fg,
    badge: parts.badge?.value ?? '',
    bg: parts.bg?.value ?? null,
  };
};
