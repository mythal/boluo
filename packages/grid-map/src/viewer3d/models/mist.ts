import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { animateVertices } from './animateVertices';

// Overlapping low domes fade into the ground and into each other at their rims.
function bank(x: number, y: number, z: number, radius: number, speed: number, segments: number) {
  const shape = new T.SphereGeometry(1, segments, 4, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed();
  const vertices = shape.getAttribute('position');
  const color = new T.BufferAttribute(new Float32Array(vertices.count * 4), 4);
  const drift = new T.BufferAttribute(new Float32Array(vertices.count * 2), 2);
  const tint = new T.Color(y < 0.1 ? '#c0d9ed' : '#fafcff');
  for (let i = 0; i < vertices.count; i++) {
    const h = vertices.getY(i);
    color.setXYZW(i, tint.r, tint.g, tint.b, 0.8 * h * h);
    drift.setXY(i, x, speed);
  }
  shape.scale(radius, radius * 0.33, radius * 0.78).translate(x, y, z);
  return shape.setAttribute('color', color).setAttribute('drift', drift);
}

export const mist = () => [
  bank(-0.12, 0, -0.14, 0.38, 0.34, 10),
  bank(0.16, 0.035, 0.05, 0.34, 0.5, 10),
  bank(-0.16, 0.105, 0.21, 0.31, 0.72, 10),
  bank(0.06, 0.16, -0.14, 0.31, 0.85, 10),
  bank(0.28, 0.15, 0.25, 0.19, 1.05, 10),
  bank(-0.23, 0.23, -0.06, 0.21, 1.2, 10),
];

// Banks on opposite sides of the cell keep a misty area from looking striped.
export const distantMist = () =>
  mergeGeometries([bank(-0.12, 0.02, 0.2, 0.42, 0.34, 6), bank(0.12, 0.1, -0.16, 0.42, 0.85, 6)]);

export const animateMist = animateVertices(
  'vec2 drift',
  `
  // Each wisp fades out downwind before reappearing on the other side.
  float seed = sin(dot(instanceMatrix[3].xz, vec2(2.17, 4.39)) + drift.y * 7.0);
  float start = drift.x + 0.095 * seed;
  float x = fract(start + 0.5 + time * drift.y) - 0.5;
  float fade = smoothstep(0.22, 0.5, abs(x));
  transformed.x += mix(x, start, rest) - drift.x;
  transformed.y *= 1.0 + 0.23 * seed;
  vColor.a *= 1.0 - mix(fade, smoothstep(0.22, 0.5, abs(start)), rest);
  `,
);
