import * as T from 'three';
import type { WallStyle } from '../boxDrawing';
import { endpointKey, type Tile } from './projection';
import { standingHeight } from './standing';

const capColor = new T.Color(0xf2e5ca);
const profiles = {
  light: { width: 0.115, height: 0.38 },
  heavy: { width: 0.23, height: 0.54 },
  rounded: { width: 0.17, height: 0.46 },
  double: { width: 0.26, height: 0.48 },
};

export const wallLedgeHeight = (style: WallStyle): number => profiles[style].height + 0.06;

interface Part {
  cell: Tile;
  x: number;
  z: number;
  angle: number;
  width: number;
  height: number;
  length: number;
  y: number;
  cap: boolean;
}

export function buildWalls(baseYByCell: ReadonlyMap<Tile, number>, initialUpright: number) {
  const cells = [...baseYByCell.keys()];
  const blocks: Part[] = [],
    posts: Part[] = [];
  const ends = new Map<string, number>();
  for (const cell of cells)
    for (const arm of cell.arms) {
      const key = endpointKey(cell, arm);
      ends.set(key, (ends.get(key) ?? 0) + 1);
    }
  for (const cell of cells) {
    if (!cell.wallStyle) continue;
    const { width, height } = profiles[cell.wallStyle];
    const { x, y: z } = cell.center;
    const rounded = cell.wallStyle === 'rounded';
    const post = (cx: number, cz: number) => {
      const diameter = width * (rounded ? 1.8 : 1.4);
      const part = {
        cell,
        x: cx,
        z: cz,
        angle: 0,
        length: diameter,
        width: diameter,
        height: height + 0.075,
        y: (height + 0.075) / 2,
        cap: false,
      };
      const list = rounded ? posts : blocks;
      list.push(part, {
        ...part,
        y: height + 0.0975,
        height: 0.045,
        width: diameter + 0.045,
        length: diameter + 0.045,
        cap: true,
      });
    };
    const [a, b] = cell.arms;
    const straight = a && b && cell.arms.length === 2 && Math.hypot(a.x + b.x, a.y + b.y) < 0.001;
    if (!straight) post(x, z);
    for (const arm of cell.arms) {
      const length = Math.hypot(arm.x, arm.y);
      const segment = {
        cell,
        x: x + arm.x / 2,
        z: z + arm.y / 2,
        length,
        width,
        height,
        y: height / 2,
        angle: -Math.atan2(arm.y, arm.x),
        cap: false,
      };
      blocks.push(segment);
      if (cell.wallStyle === 'double') {
        for (const offset of [-0.09, 0.09]) {
          blocks.push({
            ...segment,
            x: segment.x - (offset * arm.y) / length,
            z: segment.z + (offset * arm.x) / length,
            width: 0.095,
            height: 0.065,
            y: height + 0.0325,
            cap: true,
          });
        }
      } else {
        blocks.push({
          ...segment,
          width: width + 0.038,
          height: 0.045,
          y: height + 0.0225,
          cap: true,
        });
      }
      if (ends.get(endpointKey(cell, arm)) === 1) post(x + arm.x, z + arm.y);
    }
  }
  function batch(parts: Part[], geometry: T.BufferGeometry) {
    const mesh = new T.InstancedMesh(geometry, new T.MeshLambertMaterial({}), parts.length);
    mesh.frustumCulled = false;
    parts.forEach((part, i) => {
      const color = new T.Color(part.cell.parts?.text?.value.fg ?? '#647084');
      if (part.cap) color.lerp(capColor, 0.36);
      mesh.setColorAt(i, color);
    });
    return { mesh, parts };
  }
  const batches = [
    batch(blocks, new T.BoxGeometry()),
    batch(posts, new T.CylinderGeometry(0.5, 0.5, 1, 16)),
  ];

  let placedUpright = initialUpright;
  const transform = new T.Object3D();

  function place(upright: number) {
    placedUpright = upright;
    const heightScale = standingHeight(upright);
    for (const { mesh, parts } of batches) {
      parts.forEach((part, i) => {
        const baseY = baseYByCell.get(part.cell)!;
        transform.position.set(part.x, baseY + part.y * heightScale, part.z);
        transform.rotation.y = part.angle;
        transform.scale.set(part.length, part.height * heightScale, part.width);
        transform.updateMatrix();
        mesh.setMatrixAt(i, transform.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.boundingSphere = null;
    }
  }
  place(initialUpright);

  return {
    batches,
    update(upright: number) {
      if (upright !== placedUpright) place(upright);
    },
  };
}
