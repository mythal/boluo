import {
  assistColor,
  hexToOklab,
  type OklabColor,
  oklchToHex,
  type ColorVision,
  type Deficiency,
} from '@boluo/color';
import { BoundedCache } from './boundedCache';
import type { Cell, Layer } from './model';
import { PALETTE, type PresetColor } from './presets';

// Palette tuning penalizes large shifts from the original colors to preserve terrain cues.
const adjustedPresets: Record<Deficiency, Partial<Record<PresetColor['name'], string>>> = {
  protan: {
    brown: '#B7685A',
    darkGreen: '#506611',
    blue: '#366DD6',
    red: '#B9192D',
    purple: '#943CAE',
    sand: '#F4ECBE',
    lightGreen: '#8CB661',
    lightBlue: '#7B92CC',
    lightRed: '#FBA4AB',
    lightPurple: '#C7A7F7',
  },
  deutan: {
    brown: '#B67645',
    darkGreen: '#246026',
    blue: '#2C4AB5',
    orange: '#F47A00',
    purple: '#9445BC',
    sand: '#FAE0B7',
    lightGreen: '#69BC7E',
    lightBlue: '#78ACDC',
    lightRed: '#FBA893',
    lightPurple: '#D9B2FF',
  },
  tritan: {
    darkGreen: '#3F5C0A',
    orange: '#F07017',
    sand: '#FEE8BD',
    lightGreen: '#7AD79E',
    lightBlue: '#61B3CF',
    lightRed: '#EE9899',
    yellow: '#FFC934',
    lightPurple: '#C1A1F0',
  },
};

const NEUTRAL_CHROMA_THRESHOLD = 0.0001;
const PRESET_EQUAL_WEIGHT_DISTANCE = 0.08;
const MAX_CACHED_COLORS = 512;

function presetOffsetsFor(mode: Deficiency) {
  return PALETTE.map(({ name, color }) => {
    const point = hexToOklab(color)!;
    const target = hexToOklab(adjustedPresets[mode][name] ?? color)!;
    return {
      point,
      chroma: Math.hypot(point.a, point.b),
      dl: target.l - point.l,
      da: target.a - point.a,
      db: target.b - point.b,
    };
  });
}
const presetOffsets = {
  protan: presetOffsetsFor('protan'),
  deutan: presetOffsetsFor('deutan'),
  tritan: presetOffsetsFor('tritan'),
};

function applyOklabOffset(source: OklabColor, dl: number, da: number, db: number) {
  const a = source.a + da,
    b = source.b + db;
  return oklchToHex({
    l: source.l + dl,
    c: Math.hypot(a, b),
    h: (Math.atan2(b, a) * 180) / Math.PI,
  });
}

export function mapDisplayColor(color: string, vision: ColorVision) {
  const { mode, strength } = vision;
  if (mode === 'none' || !strength) return color;
  const source = hexToOklab(color);
  if (!source) return color;
  const chroma = Math.hypot(source.a, source.b);
  if (chroma < NEUTRAL_CHROMA_THRESHOLD) return color;

  const generalAdjustment = hexToOklab(assistColor(color, vision))!;
  let totalWeight = 1;
  let dl = generalAdjustment.l - source.l,
    da = generalAdjustment.a - source.a,
    db = generalAdjustment.b - source.b;
  for (const anchor of presetOffsets[mode]) {
    const preset = anchor.point;
    const distanceSquared =
      (source.l - preset.l) ** 2 + (source.a - preset.a) ** 2 + (source.b - preset.b) ** 2;
    if (distanceSquared === 0)
      return applyOklabOffset(
        source,
        strength * anchor.dl,
        strength * anchor.da,
        strength * anchor.db,
      );
    const presetWeight = (PRESET_EQUAL_WEIGHT_DISTANCE ** 2 / distanceSquared) ** 2;
    totalWeight += presetWeight;
    const chromaScale = Math.min(1, chroma / anchor.chroma);
    const scaledWeight = presetWeight * strength * chromaScale;
    dl += scaledWeight * anchor.dl;
    da += scaledWeight * anchor.da;
    db += scaledWeight * anchor.db;
  }
  return applyOklabOffset(source, dl / totalWeight, da / totalWeight, db / totalWeight);
}

export function createMapDisplay(vision?: ColorVision) {
  const isEnabled = vision != null && vision.mode !== 'none' && vision.strength > 0;
  const colors = new BoundedCache<string>(MAX_CACHED_COLORS);
  const layers = new WeakMap<Layer, Layer>();
  function color(source: string) {
    if (!isEnabled) return source;
    return colors.getOrCompute(source, () => mapDisplayColor(source, vision));
  }
  function cell(source: Cell): Cell {
    if (!isEnabled) return source;
    return { ...source, fg: source.fg && color(source.fg), bg: source.bg && color(source.bg) };
  }
  function layer(source: Layer): Layer {
    const cached = layers.get(source);
    if (cached) return cached;
    const cells: Record<string, Cell> = {};
    for (const [key, value] of Object.entries(source.cells)) cells[key] = cell(value);
    const result = { ...source, cells };
    layers.set(source, result);
    return result;
  }
  return {
    isEnabled,
    color,
    cell,
    layers: (source: readonly Layer[]) => (isEnabled ? source.map(layer) : source),
  };
}
