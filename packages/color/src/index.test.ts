import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import {
  apcaContrast,
  computeColors,
  contrastRatio,
  generateColor,
  hexToOklab,
  hexToOklch,
  isGameColor,
  oklchToHex,
  parseColorPart,
  parseGameColor,
  parseHexColor,
  PALETTE_PREFIX,
  palette,
  mixHexColors,
  relativeLuminance,
  resolveNameColor,
} from '@boluo/color';

describe('parseHexColor', () => {
  test('parses valid hex colors', () => {
    assert.strictEqual(parseHexColor('#000000'), '#000000');
    assert.strictEqual(parseHexColor('#FFFFFF'), '#FFFFFF');
    assert.strictEqual(parseHexColor('#ff0000'), '#ff0000');
    assert.strictEqual(parseHexColor('#AbCdEf'), '#AbCdEf');
  });

  test('rejects invalid hex colors', () => {
    assert.strictEqual(parseHexColor('#000'), null);
    assert.strictEqual(parseHexColor('#0000000'), null);
    assert.strictEqual(parseHexColor('000000'), null);
    assert.strictEqual(parseHexColor('#gggggg'), null);
    assert.strictEqual(parseHexColor(''), null);
  });
});

describe('isGameColor', () => {
  test('accepts hex, palette, random, and theme-paired colors', () => {
    assert.equal(isGameColor('#AABBCC'), true);
    assert.equal(isGameColor('palette:blue'), true);
    assert.equal(isGameColor('seed:test;#AABBCC'), true);
    assert.equal(isGameColor(''), true);
  });

  test('rejects unknown or malformed colors', () => {
    assert.equal(isGameColor('palette:unknown'), false);
    assert.equal(isGameColor('seed:'), false);
    assert.equal(isGameColor('#fff'), false);
    assert.equal(isGameColor('#AABBCC;#DDEEFF;#001122'), false);
  });
});

describe('color contrast', () => {
  test('calculates WCAG relative luminance and contrast', () => {
    assert.equal(relativeLuminance('#000000'), 0);
    assert.equal(relativeLuminance('#FFFFFF'), 1);
    assert.ok(Math.abs((relativeLuminance('#FF0000') ?? 0) - 0.2126) < 0.000001);
    assert.equal(contrastRatio('#000000', '#FFFFFF'), 21);
    assert.equal(relativeLuminance('invalid'), null);
  });

  test('mixes opaque colors in sRGB', () => {
    assert.equal(mixHexColors('#000000', '#FFFFFF'), '#808080');
    assert.equal(mixHexColors('#FF0000', '#0000FF', 0.25), '#4000BF');
    assert.equal(mixHexColors('invalid', '#FFFFFF'), null);
  });

  test('converts sRGB red to Cartesian OKLab coordinates', () => {
    const red = hexToOklab('#ff0000');
    assert.ok(red);
    assert.ok(Math.abs(red.l - 0.627955) < 1e-6);
    assert.ok(Math.abs(red.a - 0.224863) < 1e-6);
    assert.ok(Math.abs(red.b - 0.125846) < 1e-6);
    assert.equal(hexToOklab('invalid'), null);
  });

  test('round-trips sRGB hex through OKLCH and gamut-maps out-of-gamut chroma', () => {
    const sample = '#3B82F6';
    const oklch = hexToOklch(sample);
    assert.ok(oklch != null);
    assert.equal(oklchToHex(oklch), sample);
    assert.equal(hexToOklch('invalid'), null);
    assert.match(oklchToHex({ l: 0.65, c: 0.4, h: 120 }), /^#[0-9A-F]{6}$/);
  });

  test('computes signed APCA contrast', () => {
    const darkOnLight = apcaContrast('#000000', '#FFFFFF');
    const lightOnDark = apcaContrast('#FFFFFF', '#000000');
    assert.ok((darkOnLight ?? 0) > 100);
    assert.ok((lightOnDark ?? 0) < -100);
    assert.equal(apcaContrast('#808080', '#808080'), 0);
    assert.equal(apcaContrast('invalid', '#FFFFFF'), null);
  });

  test('leaves colors untouched when they already meet APCA contrast', () => {
    const resolved = resolveNameColor('#1D2B53', '#FFFFFF');
    assert.deepStrictEqual(resolved, {
      color: '#1D2B53',
      useContrastPlate: false,
      adjusted: false,
    });
  });

  test('uses a contrast plate for near-white on light and near-black on dark', () => {
    assert.deepStrictEqual(resolveNameColor('#FFFFFF', '#F6F6F6'), {
      color: '#FFFFFF',
      useContrastPlate: true,
      adjusted: true,
    });
    assert.deepStrictEqual(resolveNameColor('#000000', '#2E323A'), {
      color: '#000000',
      useContrastPlate: true,
      adjusted: true,
    });
  });

  test('adjusts OKLCH lightness for chromatic low-contrast colors without triggering a plate', () => {
    const yellowOnLight = resolveNameColor('#FACC15', '#F6F6F6');
    assert.ok(yellowOnLight != null);
    assert.equal(yellowOnLight.useContrastPlate, false);
    assert.equal(yellowOnLight.adjusted, true);
    assert.ok(Math.abs(apcaContrast(yellowOnLight.color, '#F6F6F6') ?? 0) >= 59.5);

    const navyOnDark = resolveNameColor('#1D2B53', '#3A414C');
    assert.ok(navyOnDark != null);
    assert.equal(navyOnDark.useContrastPlate, false);
    assert.equal(navyOnDark.adjusted, true);
    assert.ok(Math.abs(apcaContrast(navyOnDark.color, '#3A414C') ?? 0) >= 59.5);
  });

  test('falls back to OKLCH adjustment when allowContrastPlate is false', () => {
    const whiteOnLight = resolveNameColor('#FFFFFF', '#F6F6F6', { allowContrastPlate: false });
    assert.ok(whiteOnLight != null);
    assert.equal(whiteOnLight.useContrastPlate, false);
    assert.equal(whiteOnLight.adjusted, true);
    assert.ok(Math.abs(apcaContrast(whiteOnLight.color, '#F6F6F6') ?? 0) >= 59.5);
  });

  test('chooses higher-contrast APCA polarity on mid-gray backgrounds', () => {
    const lightOnMidGray = resolveNameColor('#E5E5E5', '#737373', { allowContrastPlate: false });
    assert.ok(lightOnMidGray != null);
    assert.ok(Math.abs(apcaContrast(lightOnMidGray.color, '#737373') ?? 0) >= 59.5);
    assert.equal(resolveNameColor('invalid', '#FFFFFF'), null);
    assert.equal(resolveNameColor('#FFFFFF', 'invalid'), null);
  });
});

describe('generateColor', () => {
  test('is deterministic per seed', () => {
    const color1 = generateColor('test-seed');
    const color2 = generateColor('test-seed');
    assert.strictEqual(color1, color2);
  });

  test('differs for different seeds', () => {
    const color1 = generateColor('seed1');
    const color2 = generateColor('seed2');
    assert.notStrictEqual(color1, color2);
  });

  test('generates valid hex colors', () => {
    const color = generateColor('test');
    assert.match(color, /^#[0-9A-F]{6}$/);
  });

  test('respects lightness delta', () => {
    const colorNormal = generateColor('test', 0);
    const colorBrighter = generateColor('test', 0.1);
    assert.notStrictEqual(colorNormal, colorBrighter);
  });
});

describe('parseColorPart', () => {
  test('parses palette colors', () => {
    const result = parseColorPart('palette:blue');
    assert.deepStrictEqual(result, { type: 'palette', key: 'blue' });
  });

  test('parses random colors', () => {
    const result = parseColorPart('seed:test-seed');
    assert.deepStrictEqual(result, { type: 'random', seed: 'test-seed' });
  });

  test('parses hex colors', () => {
    const result = parseColorPart('#FF0000');
    assert.deepStrictEqual(result, { type: 'hex', color: '#FF0000' });
  });

  test('defaults to random with empty seed for invalid input', () => {
    const result = parseColorPart('invalid');
    assert.deepStrictEqual(result, { type: 'random', seed: '' });
  });

  test('defaults to random for an unknown palette', () => {
    const result = parseColorPart('palette:unknown');
    assert.deepStrictEqual(result, { type: 'random', seed: '' });
  });
});

describe('parseGameColor', () => {
  test('parses single color for both themes', () => {
    const result = parseGameColor('#FF0000');
    assert.deepStrictEqual(result, {
      light: { type: 'hex', color: '#FF0000' },
      dark: { type: 'hex', color: '#FF0000' },
    });
  });

  test('parses separate light and dark colors', () => {
    const result = parseGameColor('palette:blue;palette:red');
    assert.deepStrictEqual(result, {
      light: { type: 'palette', key: 'blue' },
      dark: { type: 'palette', key: 'red' },
    });
  });

  test('handles empty string', () => {
    const result = parseGameColor('');
    assert.deepStrictEqual(result, {
      light: { type: 'random', seed: '' },
      dark: { type: 'random', seed: '' },
    });
  });

  test('handles mixed color types', () => {
    const result = parseGameColor('#FF0000;seed:test');
    assert.deepStrictEqual(result, {
      light: { type: 'hex', color: '#FF0000' },
      dark: { type: 'random', seed: 'test' },
    });
  });
});

describe('computeColors', () => {
  test('returns palette values per theme', () => {
    const colors = computeColors('uid', {
      light: { type: 'palette', key: 'blue' },
      dark: { type: 'palette', key: 'red' },
    });

    assert.deepStrictEqual(colors, {
      light: palette.blue.light,
      dark: palette.red.dark,
    });
  });

  test('generates uppercase hex for hex input', () => {
    const colors = computeColors('uid', {
      light: { type: 'hex', color: '#ff00aa' },
      dark: { type: 'hex', color: '#00ffbb' },
    });

    assert.deepStrictEqual(colors, {
      light: '#FF00AA',
      dark: '#00FFBB',
    });
  });
});

describe('constants', () => {
  test('palette prefix', () => {
    assert.strictEqual(PALETTE_PREFIX, 'palette:');
  });
});
