import {
  hexToRgb,
  rgbToHex,
  srgbChannelToLinear,
  linearChannelToSrgb,
  hexToOklch,
  oklchToHex,
} from './contrast';

export type Deficiency = 'protan' | 'deutan' | 'tritan';
export interface ColorVision {
  mode: Deficiency | 'none';
  /** Fraction of the adjustment, from 0 to 1. */
  strength: number;
}

type Triple = readonly [number, number, number];
const dot = ([x, y, z]: Triple, [r, g, b]: Triple) => x * r + y * g + z * b;

// Machado (2009) at full severity, with Brettel (1997) for tritan via https://github.com/DaltonLens/libDaltonLens.
const simulateLinearRgb = (rgb: Triple, mode: Deficiency): Triple => {
  switch (mode) {
    case 'protan':
      return [
        dot([0.152286, 1.052583, -0.204868], rgb),
        dot([0.114503, 0.786281, 0.099216], rgb),
        dot([-0.003882, -0.048116, 1.051998], rgb),
      ];
    case 'deutan':
      return [
        dot([0.367322, 0.860646, -0.227968], rgb),
        dot([0.280085, 0.672501, 0.047413], rgb),
        dot([-0.01182, 0.04294, 0.968881], rgb),
      ];
    case 'tritan':
      return dot([0.03901, -0.02788, -0.01113], rgb) >= 0
        ? [
            dot([1.01277, 0.13548, -0.14826], rgb),
            dot([-0.01243, 0.86812, 0.14431], rgb),
            dot([0.07589, 0.805, 0.11911], rgb),
          ]
        : [
            dot([0.93678, 0.18979, -0.12657], rgb),
            dot([0.06154, 0.81526, 0.1232], rgb),
            dot([-0.37562, 1.12767, 0.24796], rgb),
          ];
  }
};

const hexToLinearRgb = (color: string): Triple | null => {
  const rgb = hexToRgb(color);
  return (
    rgb && [srgbChannelToLinear(rgb.r), srgbChannelToLinear(rgb.g), srgbChannelToLinear(rgb.b)]
  );
};
const linearRgbToHex = ([r, g, b]: Triple) =>
  rgbToHex({ r: linearChannelToSrgb(r), g: linearChannelToSrgb(g), b: linearChannelToSrgb(b) });

export function simulateVision(color: string, mode: Deficiency): string {
  const rgb = hexToLinearRgb(color);
  return rgb ? linearRgbToHex(simulateLinearRgb(rgb, mode)) : color;
}

const ERROR_REDISTRIBUTION_WEIGHT = 0.7;
export function daltonize(color: string, { mode, strength }: ColorVision): string {
  const rgb = hexToLinearRgb(color);
  if (!rgb || mode === 'none' || !strength) return color;
  const [r, g, b] = rgb;
  const [x, y, z] = simulateLinearRgb(rgb, mode);
  const dr = (r - x) * strength,
    dg = (g - y) * strength,
    db = (b - z) * strength;
  switch (mode) {
    case 'protan':
      return linearRgbToHex([
        r,
        g + dg + ERROR_REDISTRIBUTION_WEIGHT * dr,
        b + db + ERROR_REDISTRIBUTION_WEIGHT * dr,
      ]);
    case 'deutan':
      return linearRgbToHex([
        r + dr + ERROR_REDISTRIBUTION_WEIGHT * dg,
        g,
        b + db + ERROR_REDISTRIBUTION_WEIGHT * dg,
      ]);
    case 'tritan':
      return linearRgbToHex([
        r + dr + ERROR_REDISTRIBUTION_WEIGHT * db,
        g + dg + ERROR_REDISTRIBUTION_WEIGHT * db,
        b,
      ]);
  }
}

const NEUTRAL_CHROMA_THRESHOLD = 0.0001;
const FULL_STRENGTH_CHROMA = 0.15;
const LIGHTNESS_FADE_RANGE = 0.24;

const namePaletteAdjustments = {
  protan: { axisDegrees: 30, rotationDegrees: -10, lightnessOffset: -0.14 },
  deutan: { axisDegrees: 20, rotationDegrees: -35, lightnessOffset: 0.14 },
  tritan: { axisDegrees: 95, rotationDegrees: 10, lightnessOffset: 0.02 },
};

export function assistColor(color: string, { mode, strength }: ColorVision): string {
  if (mode === 'none' || !strength) return color;
  const value = hexToOklch(color);
  if (!value || value.c < NEUTRAL_CHROMA_THRESHOLD) return color;
  const { l, c, h } = value;
  const { axisDegrees, rotationDegrees, lightnessOffset } = namePaletteAdjustments[mode];
  const axisProjection = Math.cos(((h - axisDegrees) * Math.PI) / 180);
  const projectedStrength = Math.min(1, c / FULL_STRENGTH_CHROMA) * strength * axisProjection;
  const lightnessDelta = lightnessOffset * projectedStrength;
  const lightnessHeadroom = lightnessDelta > 0 ? 1 - l : l;
  return oklchToHex({
    l: l + lightnessDelta * Math.min(1, lightnessHeadroom / LIGHTNESS_FADE_RANGE),
    c,
    h: h + rotationDegrees * projectedStrength * axisProjection,
  });
}
