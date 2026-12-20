import * as T from 'three';
import type { Pixel } from '../../editor/layout';

export type ColorAt = (y: number, face: number) => T.Color;

export function part(
  shape: T.BufferGeometry,
  color: string | ColorAt,
  place?: (shape: T.BufferGeometry) => void,
) {
  const geometry = shape.index ? shape.toNonIndexed() : shape;
  geometry.deleteAttribute('uv');
  place?.(geometry);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const plain = new T.Color(typeof color === 'string' ? color : undefined);
  for (let i = 0; i < position.count; i++) {
    const { r, g, b } =
      typeof color === 'string' ? plain : color(position.getY(i), Math.floor(i / 6));
    // Darken the foot of painted pieces, leaving the luminous flame gradients intact.
    const shade =
      typeof color === 'string'
        ? 0.64 + 0.36 * T.MathUtils.smoothstep(position.getY(i), 0, 0.32)
        : 1;
    colors.set([r * shade, g * shade, b * shade], i * 3);
  }
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
  return geometry;
}

export const box = (
  color: string,
  [width, height, depth]: readonly [number, number, number],
  [x, bottom, z]: readonly [number, number, number],
) =>
  part(new T.BoxGeometry(width, height, depth), color, (g) =>
    g.translate(x, bottom + height / 2, z),
  );

export const cylinder = (
  color: string,
  [top, base, height]: readonly [number, number, number],
  bottom: number,
  segments = 12,
) =>
  part(new T.CylinderGeometry(top, base, height, segments), color, (g) =>
    g.translate(0, bottom + height / 2, 0),
  );

export function facets(
  points: T.Vector3[],
  color: string,
  place?: (shape: T.BufferGeometry) => void,
) {
  const geometry = new T.BufferGeometry().setFromPoints(points);
  geometry.computeVertexNormals();
  return part(geometry, color, place);
}

export const ringPoint = (radius: number, height: number, turn: number) =>
  new T.Vector3(
    radius * Math.sin(turn * 2 * Math.PI),
    height,
    radius * Math.cos(turn * 2 * Math.PI),
  );

export function moveVertices(geometry: T.BufferGeometry, move: (vertex: T.Vector3) => void) {
  const position = geometry.getAttribute('position');
  const vertex = new T.Vector3();
  for (let i = 0; i < position.count; i++) {
    move(vertex.fromBufferAttribute(position, i));
    position.setXYZ(i, vertex.x, vertex.y, vertex.z);
  }
}

export const edgesOf = (corners: readonly Pixel[]) =>
  corners.map((from, i) => ({ from, to: corners[(i + 1) % corners.length]! }));

export const crown = (color: string, radius: number, height: number, bottom: number) =>
  part(new T.ConeGeometry(radius, height, 5, 1, true), color, (g) =>
    g.translate(0, bottom + height / 2, 0),
  );
