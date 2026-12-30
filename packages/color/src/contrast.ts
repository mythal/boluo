export const parseHexColor = (color: string): string | null => {
  if (/^#[0-9a-fA-F]{6}$/.test(color)) {
    return color;
  }
  return null;
};

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export const hexToRgb = (color: string): RgbColor | null => {
  const parsed = parseHexColor(color);
  if (parsed == null) return null;
  return {
    r: Number.parseInt(parsed.slice(1, 3), 16) / 255,
    g: Number.parseInt(parsed.slice(3, 5), 16) / 255,
    b: Number.parseInt(parsed.slice(5, 7), 16) / 255,
  };
};

export const rgbToHex = ({ r, g, b }: RgbColor): string => {
  const channelToHex = (channel: number) =>
    Math.round(Math.max(0, Math.min(1, channel)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${channelToHex(r)}${channelToHex(g)}${channelToHex(b)}`.toUpperCase();
};

export const srgbChannelToLinear = (channel: number): number =>
  channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

export const linearChannelToSrgb = (channel: number): number =>
  channel <= 0.0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - 0.055;

/** WCAG relative luminance for an sRGB hex color. */
export const relativeLuminance = (color: string): number | null => {
  const rgb = hexToRgb(color);
  if (rgb == null) return null;
  return (
    0.2126 * srgbChannelToLinear(rgb.r) +
    0.7152 * srgbChannelToLinear(rgb.g) +
    0.0722 * srgbChannelToLinear(rgb.b)
  );
};

/** WCAG contrast ratio between two opaque sRGB hex colors. */
export const contrastRatio = (first: string, second: string): number | null => {
  const firstLuminance = relativeLuminance(first);
  const secondLuminance = relativeLuminance(second);
  if (firstLuminance == null || secondLuminance == null) return null;
  const lighter = Math.max(firstLuminance, secondLuminance);
  const darker = Math.min(firstLuminance, secondLuminance);
  return (lighter + 0.05) / (darker + 0.05);
};

/** Mix two opaque hex colors in sRGB, matching CSS `color-mix(in srgb, ...)`. */
export const mixHexColors = (first: string, second: string, firstWeight = 0.5): string | null => {
  const firstRgb = hexToRgb(first);
  const secondRgb = hexToRgb(second);
  if (firstRgb == null || secondRgb == null) return null;
  const weight = Math.max(0, Math.min(1, firstWeight));
  return rgbToHex({
    r: firstRgb.r * weight + secondRgb.r * (1 - weight),
    g: firstRgb.g * weight + secondRgb.g * (1 - weight),
    b: firstRgb.b * weight + secondRgb.b * (1 - weight),
  });
};

export interface OklchColor {
  l: number;
  c: number;
  h: number;
}

export interface OklabColor {
  l: number;
  a: number;
  b: number;
}

const rgbToOklab = ({ r, g, b }: RgbColor): OklabColor => {
  const lr = srgbChannelToLinear(r);
  const lg = srgbChannelToLinear(g);
  const lb = srgbChannelToLinear(b);

  const l = 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb;
  const m = 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb;
  const s = 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb;

  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const b_ = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

  return { l: L, a, b: b_ };
};

export const hexToOklab = (color: string): OklabColor | null => {
  const rgb = hexToRgb(color);
  return rgb && rgbToOklab(rgb);
};

const rgbToOklch = (rgb: RgbColor): OklchColor => {
  const { l, a, b } = rgbToOklab(rgb);
  let h = (Math.atan2(b, a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { l, c: Math.hypot(a, b), h };
};

export const hexToOklch = (color: string): OklchColor | null => {
  const rgb = hexToRgb(color);
  if (rgb == null) return null;
  return rgbToOklch(rgb);
};

const oklchToLinearRgb = ({ l, c, h }: OklchColor): RgbColor => {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const b = c * Math.sin(rad);

  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;

  const l3 = l_ * l_ * l_;
  const m3 = m_ * m_ * m_;
  const s3 = s_ * s_ * s_;

  return {
    r: 4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    g: -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    b: -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  };
};

const isInLinearGamut = ({ r, g, b }: RgbColor): boolean =>
  r >= -1e-4 && r <= 1 + 1e-4 && g >= -1e-4 && g <= 1 + 1e-4 && b >= -1e-4 && b <= 1 + 1e-4;

/** Convert OKLCH to an sRGB hex color, mapping chroma into gamut while preserving L and H. */
export const oklchToHex = ({ l, c, h }: OklchColor): string => {
  const clampedL = Math.max(0, Math.min(1, l));
  if (clampedL <= 0.001) return '#000000';
  if (clampedL >= 0.999) return '#FFFFFF';

  const safeC = Math.max(0, c);
  const direct = oklchToLinearRgb({ l: clampedL, c: safeC, h });
  if (isInLinearGamut(direct)) {
    return rgbToHex({
      r: linearChannelToSrgb(Math.max(0, Math.min(1, direct.r))),
      g: linearChannelToSrgb(Math.max(0, Math.min(1, direct.g))),
      b: linearChannelToSrgb(Math.max(0, Math.min(1, direct.b))),
    });
  }

  let lo = 0;
  let hi = safeC;
  for (let i = 0; i < 16; i += 1) {
    const mid = (lo + hi) / 2;
    if (isInLinearGamut(oklchToLinearRgb({ l: clampedL, c: mid, h }))) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const mapped = oklchToLinearRgb({ l: clampedL, c: lo, h });
  return rgbToHex({
    r: linearChannelToSrgb(Math.max(0, Math.min(1, mapped.r))),
    g: linearChannelToSrgb(Math.max(0, Math.min(1, mapped.g))),
    b: linearChannelToSrgb(Math.max(0, Math.min(1, mapped.b))),
  });
};

const apcaLuminance = ({ r, g, b }: RgbColor): number => {
  const y = 0.2126729 * r ** 2.4 + 0.7151522 * g ** 2.4 + 0.072175 * b ** 2.4;
  return y < 0.022 ? y + (0.022 - y) ** 1.414 : y;
};

const APCA_BLACK_Y = apcaLuminance({ r: 0, g: 0, b: 0 });
const APCA_WHITE_Y = apcaLuminance({ r: 1, g: 1, b: 1 });

const apcaFromLuminances = (yTxt: number, yBg: number): number => {
  if (Math.abs(yBg - yTxt) < 0.0005) return 0;
  if (yBg > yTxt) {
    const sapc = (yBg ** 0.56 - yTxt ** 0.57) * 1.14;
    return sapc < 0.1 ? 0 : (sapc - 0.027) * 100;
  }
  const sapc = (yBg ** 0.65 - yTxt ** 0.62) * 1.14;
  return sapc > -0.1 ? 0 : (sapc + 0.027) * 100;
};

/**
 * APCA W3 0.0.98G-4g signed lightness contrast (Lc).
 * Positive values indicate dark text on a light background; negative values indicate light text on dark.
 */
export const apcaContrast = (textHex: string, backgroundHex: string): number | null => {
  const txt = hexToRgb(textHex);
  const bg = hexToRgb(backgroundHex);
  if (txt == null || bg == null) return null;
  return apcaFromLuminances(apcaLuminance(txt), apcaLuminance(bg));
};

export const DEFAULT_NAME_APCA_CONTRAST = 60;

export interface ResolvedNameColor {
  color: string;
  useContrastPlate: boolean;
  adjusted: boolean;
}

export interface ResolveNameColorOptions {
  targetLc?: number;
  allowContrastPlate?: boolean;
}

/**
 * Ensure a user-chosen name color is legible against the supplied background.
 *
 * - Colors that already satisfy the target APCA contrast pass through untouched.
 * - Near-white colors on light backgrounds and near-black colors on dark backgrounds
 *   keep their original hex and opt into a theme contrast plate so white stays white
 *   and black stays black.
 * - All other low-contrast colors have only their OKLCH lightness minimally adjusted
 *   while preserving hue and maximal in-gamut chroma.
 */
export const resolveNameColor = (
  foreground: string,
  background: string,
  {
    targetLc = DEFAULT_NAME_APCA_CONTRAST,
    allowContrastPlate = true,
  }: ResolveNameColorOptions = {},
): ResolvedNameColor | null => {
  const normalizedForeground = parseHexColor(foreground)?.toUpperCase();
  const fgRgb = normalizedForeground == null ? null : hexToRgb(normalizedForeground);
  const bgRgb = hexToRgb(background);
  if (normalizedForeground == null || fgRgb == null || bgRgb == null) return null;

  const fgY = apcaLuminance(fgRgb);
  const bgY = apcaLuminance(bgRgb);
  if (Math.abs(apcaFromLuminances(fgY, bgY)) >= targetLc) {
    return {
      color: normalizedForeground,
      useContrastPlate: false,
      adjusted: false,
    };
  }

  const fgOklch = rgbToOklch(fgRgb);
  // Choose the direction (darken vs lighten) that achieves higher APCA contrast against this background.
  const shouldDarken =
    Math.abs(apcaFromLuminances(APCA_BLACK_Y, bgY)) >=
    Math.abs(apcaFromLuminances(APCA_WHITE_Y, bgY));
  const isNearWhiteOnLight = shouldDarken && fgOklch.l >= 0.91 && fgOklch.c <= 0.045;
  const isNearBlackOnDark = !shouldDarken && fgOklch.l <= 0.26 && fgOklch.c <= 0.045;

  if (allowContrastPlate && (isNearWhiteOnLight || isNearBlackOnDark)) {
    return {
      color: normalizedForeground,
      useContrastPlate: true,
      adjusted: true,
    };
  }

  const effectiveC = fgOklch.c < 0.005 ? 0 : fgOklch.c;
  let lo = shouldDarken ? 0 : fgOklch.l;
  let hi = shouldDarken ? fgOklch.l : 1;

  for (let i = 0; i < 18; i += 1) {
    const mid = (lo + hi) / 2;
    const candidateHex = oklchToHex({ l: mid, c: effectiveC, h: fgOklch.h });
    const candidateRgb = hexToRgb(candidateHex);
    if (candidateRgb == null) break;
    const ok = Math.abs(apcaFromLuminances(apcaLuminance(candidateRgb), bgY)) >= targetLc;
    if (shouldDarken) {
      if (ok) lo = mid;
      else hi = mid;
    } else {
      if (ok) hi = mid;
      else lo = mid;
    }
  }

  const finalL = shouldDarken ? lo : hi;
  return {
    color: oklchToHex({ l: finalL, c: effectiveC, h: fgOklch.h }),
    useContrastPlate: false,
    adjusted: true,
  };
};
