import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { tracePolygon } from '../editor/canvas';
import type { TwemojiCache } from '../editor/twemoji';
import { isSingleEmoji } from '../text';
import { groupBy } from './cardMotion';
import { edgeMiddles, endpointKey, sharedEdges, type Projection, type Tile } from './projection';

function surface(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return { ctx, texture };
}

export function disposeMesh(mesh: T.Mesh) {
  mesh.geometry.dispose();
  const material = mesh.material as T.MeshBasicMaterial;
  material.map?.dispose();
  material.dispose();
  if (mesh instanceof T.InstancedMesh) mesh.dispose();
}

export function setMaterialOpacity(material: T.Material, opacity: number) {
  const transparent = opacity < 0.99;
  if (material.transparent !== transparent) {
    material.transparent = transparent;
    material.needsUpdate = true;
  }
  material.opacity = opacity;
  material.depthWrite = !transparent;
}

export function boardBase(data: Projection) {
  const limit = 2048;
  const { width, height } = data;
  const scale = Math.min(100, limit / Math.max(width, height));
  const { ctx, texture } = surface(Math.ceil(width * scale), Math.ceil(height * scale));
  ctx.scale(ctx.canvas.width / width, ctx.canvas.height / height);
  const mesh = new T.Mesh(
    new T.PlaneGeometry(width, height),
    new T.MeshBasicMaterial({ map: texture }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(width / 2, 0, height / 2);
  const rim = new T.Mesh(
    new RoundedBoxGeometry(width + 0.34, 0.36, height + 0.34, 2, 0.09),
    new T.MeshLambertMaterial({ color: 0x7d5136 }),
  );
  rim.position.set(width / 2, -0.2, height / 2);

  ctx.fillStyle = '#b89266';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#f5efde';
  ctx.strokeStyle = '#b6b2a6';
  ctx.lineWidth = 0.018;
  for (const { center, corners } of data.cells) {
    ctx.beginPath();
    tracePolygon(
      ctx,
      corners.map((p) => ({ x: p.x + center.x, y: p.y + center.y })),
    );
    ctx.fill();
    ctx.stroke();
  }

  return [rim, mesh];
}

// One soft, instanced footprint per piece. It follows movement without a shadow map.
export function contactShadows(count: number) {
  const { ctx, texture } = surface(64, 64);
  const fade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, '#301e2070');
  fade.addColorStop(0.48, '#301e202a');
  fade.addColorStop(1, '#301e2000');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 64, 64);
  const mesh = new T.InstancedMesh(
    new T.PlaneGeometry().rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
    count,
  );
  mesh.frustumCulled = false;
  return mesh;
}

export function atlas<Item>(
  items: readonly Item[],
  limit: number,
  span: number,
  keyFor: (item: Item) => unknown[],
  paint: (ctx: CanvasRenderingContext2D, item: Item) => void,
  painted?: { readonly emoji: TwemojiCache; readonly textsOf: (item: Item) => readonly string[] },
) {
  const byKey = new Map<string, number>();
  const unique: Item[] = [];
  const slots = items.map((item) => {
    const key = JSON.stringify(keyFor(item));
    const previous = byKey.get(key);
    if (previous != null) return previous;
    const slot = unique.length;
    unique.push(item);
    byKey.set(key, slot);
    return slot;
  });
  const cols = Math.max(1, Math.ceil(Math.sqrt(unique.length)));
  const size = Math.max(16, Math.min(128, Math.floor(limit / cols)));
  const { ctx, texture } = surface(cols * size, cols * size);
  const paintSlot = (slot: number) => {
    const col = slot % cols;
    const row = Math.floor(slot / cols);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(col * size, row * size, size, size);
    const scale = size / span;
    ctx.setTransform(scale, 0, 0, scale, (col + 0.5) * size, (row + 0.5) * size);
    paint(ctx, unique[slot]!);
  };
  unique.forEach((_, slot) => paintSlot(slot));

  const missingBySlot = new Map<number, readonly string[]>();
  const missingEmojiOf = (item: Item) =>
    painted?.textsOf(item).filter((text) => isSingleEmoji(text) && !painted.emoji.get(text)) ?? [];
  unique.forEach((item, slot) => {
    const missing = missingEmojiOf(item);
    if (missing.length) missingBySlot.set(slot, missing);
  });

  /** Repaints the slots whose emoji have loaded since they were painted. */
  const refreshEmoji = () => {
    for (const [slot, wasMissing] of missingBySlot) {
      const missing = missingEmojiOf(unique[slot]!);
      if (missing.length === wasMissing.length) continue;
      paintSlot(slot);
      texture.needsUpdate = true;
      if (missing.length) missingBySlot.set(slot, missing);
      else missingBySlot.delete(slot);
    }
  };
  return { slots, cols, texture, refreshEmoji };
}

type Corner = readonly [u: number, v: number];

/** One quad per slot, with the corners in slot units from the top left and positions left to fill. */
export function atlasQuads(
  { slots, cols }: { readonly slots: readonly number[]; readonly cols: number },
  cornersOf: (index: number) => readonly Corner[],
) {
  const positions = new T.BufferAttribute(new Float32Array(slots.length * 12), 3);
  const indices: number[] = [];
  const uv: number[] = [];
  slots.forEach((slot, i) => {
    const col = slot % cols;
    const row = Math.floor(slot / cols);
    for (const [u, v] of cornersOf(i)) uv.push((col + u) / cols, 1 - (row + v) / cols);
    const j = i * 4;
    indices.push(j, j + 1, j + 2, j, j + 2, j + 3);
  });
  const geometry = new T.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  return { geometry, positions };
}

export interface PrismSpec {
  readonly tile: Tile;
  readonly y0: number;
  readonly height: number;
  readonly bg: string;
  readonly inset?: number;
  readonly hatched?: boolean;
}

export function prismBatch(items: readonly PrismSpec[], limit: number, hideSharedSides: boolean) {
  const heightOf = ({ y0, height }: PrismSpec) => `${y0}|${height}`;
  const hiddenSidesAt = hideSharedSides
    ? new Map(
        [...groupBy(items, heightOf)].map(([key, level]) => [
          key,
          sharedEdges(level.map(({ tile }) => tile)),
        ]),
      )
    : null;
  const span = 1.24;
  const { slots, cols, texture } = atlas(
    items,
    limit,
    span,
    (item) => [item.bg, !!item.hatched, item.tile.arms.length ? item.tile.text : ''],
    (ctx, item) => {
      ctx.fillStyle = item.bg;
      ctx.fillRect(-span / 2, -span / 2, span, span);
      ctx.save();
      ctx.beginPath();
      tracePolygon(ctx, item.tile.corners);
      ctx.strokeStyle = 'rgba(0,0,0,0.11)';
      ctx.lineWidth = 0.022;
      ctx.stroke();
      ctx.clip();
      if (item.hatched) {
        ctx.strokeStyle = 'rgba(40,51,67,.28)';
        ctx.lineWidth = 0.045;
        ctx.beginPath();
        for (let i = -2; i <= 2; i += 0.24) {
          ctx.moveTo(i - 1, -1);
          ctx.lineTo(i + 1, 1);
        }
        ctx.stroke();
      }
      if (item.tile.arms.length) {
        ctx.beginPath();
        for (const arm of item.tile.arms) {
          ctx.moveTo(0.05, 0.06);
          ctx.lineTo(arm.x + 0.05, arm.y + 0.06);
        }
        ctx.lineCap = 'round';
        ctx.lineWidth = 0.22;
        ctx.strokeStyle = '#17223230';
        ctx.stroke();
      }
      ctx.restore();
    },
  );

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const faceOwner: Tile[] = [];

  items.forEach((item, i) => {
    const slot = slots[i]!;
    const col = slot % cols;
    const row = Math.floor(slot / cols);
    const cxSlot = col + 0.5;
    const cySlot = row + 0.5;
    const plainBgU = (col + 0.04) / cols;
    const plainBgV = 1 - (row + 0.04) / cols;

    const { center, corners } = item.tile;
    const inset = item.inset ?? 1;
    const yBot = item.y0;
    const yTop = item.y0 + item.height;
    const n = corners.length;
    const hiddenSides = hiddenSidesAt?.get(heightOf(item));
    const sideMiddles = hiddenSides ? edgeMiddles(corners) : [];

    const topStart = positions.length / 3;
    for (let j = 0; j < n; j++) {
      const p = corners[j]!;
      const px = p.x * inset;
      const py = p.y * inset;
      positions.push(center.x + px, yTop, center.y + py);
      normals.push(0, 1, 0);
      uvs.push((cxSlot + px / span) / cols, 1 - (cySlot + py / span) / cols);
      colors.push(1, 1, 1);
      if (j >= 2) {
        indices.push(topStart, topStart + j, topStart + j - 1);
        faceOwner.push(item.tile);
      }
    }

    for (let j = 0; j < n; j++) {
      if (hiddenSides?.has(endpointKey(item.tile, sideMiddles[j]!))) continue;
      const a = corners[j]!;
      const b = corners[(j + 1) % n]!;
      const ax = center.x + a.x * inset;
      const az = center.y + a.y * inset;
      const bx = center.x + b.x * inset;
      const bz = center.y + b.y * inset;
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      const nx = dz / len;
      const nz = -dx / len;
      const sideStart = positions.length / 3;

      positions.push(ax, yBot, az, ax, yTop, az, bx, yTop, bz, bx, yBot, bz);
      for (let k = 0; k < 4; k++) {
        normals.push(nx, 0, nz);
        uvs.push(plainBgU, plainBgV);
        colors.push(0.8, 0.8, 0.8);
      }
      indices.push(sideStart, sideStart + 1, sideStart + 2);
      faceOwner.push(item.tile);
      indices.push(sideStart, sideStart + 2, sideStart + 3);
      faceOwner.push(item.tile);
    }
  });

  const geometry = new T.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));

  const material = new T.MeshLambertMaterial({
    map: texture,
    vertexColors: true,
  });
  return { mesh: new T.Mesh(geometry, material), faceOwner };
}
