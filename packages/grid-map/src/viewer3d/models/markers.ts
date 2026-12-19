import * as T from 'three';
import { stone } from '../finishes';
import type { PropModel } from '../propModels';
import { part } from './geometry';

const red = '#f04338';
const white = '#fffaf0';

function punctuation(mark: '!' | '?', color: string) {
  const shape = new T.Shape();
  if (mark === '!') {
    shape.moveTo(-0.064, -0.13);
    shape.lineTo(-0.104, 0.31);
    shape.quadraticCurveTo(0, 0.36, 0.104, 0.31);
    shape.lineTo(0.064, -0.13);
  } else {
    shape.moveTo(-0.234, 0.14);
    shape.bezierCurveTo(-0.23, 0.43, 0.235, 0.43, 0.235, 0.15);
    shape.bezierCurveTo(0.235, -0.01, 0.065, -0.015, 0.065, -0.13);
    shape.lineTo(-0.065, -0.13);
    shape.bezierCurveTo(-0.065, 0.045, 0.095, 0.04, 0.095, 0.15);
    shape.bezierCurveTo(0.095, 0.25, -0.091, 0.25, -0.095, 0.14);
  }
  shape.closePath();
  const dot = new T.Shape();
  dot.absarc(0, -0.3, 0.076, 0, 2 * Math.PI, false);
  const stroke = new T.ExtrudeGeometry([shape, dot], {
    depth: 0.1,
    curveSegments: 6,
    bevelSize: color === white ? 0.022 : 0.014,
    bevelThickness: 0.016,
    bevelSegments: 1,
  });
  const geometry = part(stroke, color, (g) => g.translate(0, 0, -0.05));
  if (color === white) {
    // Give pale marks a contrasting bevel on light map backgrounds.
    const rim = new T.Color(stone.shadow);
    const normals = geometry.getAttribute('normal');
    const colors = geometry.getAttribute('color');
    for (let i = 0; i < normals.count; i++) {
      if (normals.getZ(i) < 0.99) colors.setXYZ(i, rim.r, rim.g, rim.b);
    }
  }
  return geometry;
}

function marker(symbols: string[], mark: '!' | '?', color: string, paired = false): PropModel {
  return {
    symbols,
    stance: 'marker',
    parts: () => {
      const right = punctuation(mark, color);
      if (!paired) return [right];
      const left = punctuation('!', color);
      const gap = mark === '?' ? 0.43 : 0.35;
      const shift = mark === '?' ? 0.15 : gap / 2;
      return [left.translate(shift - gap, 0, 0), right.translate(shift, 0, 0)];
    },
  };
}

export const markers: readonly PropModel[] = [
  marker(['!', '！'], '!', '#ffae14'),
  marker(['?', '？'], '?', '#378bef'),
  marker(['❗'], '!', red),
  marker(['❓'], '?', red),
  marker(['❕'], '!', white),
  marker(['❔'], '?', white),
  marker(['‼️'], '!', red, true),
  marker(['⁉️'], '?', red, true),
];
