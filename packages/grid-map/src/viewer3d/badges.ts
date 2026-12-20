import * as T from 'three';
import { textWidthEm } from '../editor/cellText';
import { FONT_FAMILY } from '../editor/layout';
import { BADGE_BG, BADGE_BORDER, BADGE_TEXT } from '../editor/render';
import type { TwemojiCache } from '../editor/twemoji';
import { isSingleEmoji } from '../text';
import { cardText, type CardState } from './cardMotion';
import { atlas, atlasQuads } from './meshes';
import type { Tile } from './projection';

// Canvas rounds glyph positions at sub-pixel font sizes.
export const TEXT_UNITS = 100;
export const BADGE_BORDER_WIDTH = 0.022;
export const CORNER_BADGE = { right: 0.52, bottom: 0.48, height: 0.34, maxWidth: 0.6 };
const CENTER_BADGE = { height: 0.56, maxWidth: 0.8 };

export function badgeBox(tile: Tile) {
  const badge = tile.parts?.badge?.value;
  if (!badge) return null;
  const inCorner = cardText(tile) !== '';
  const { height, maxWidth } = inCorner ? CORNER_BADGE : CENTER_BADGE;
  const padding = height * 0.25;
  const textWidth = textWidthEm(badge, 600);
  const fontSize = Math.min(height * 0.78, (maxWidth - padding * 2) / textWidth);
  const width = isSingleEmoji(badge)
    ? height
    : Math.max(height, textWidth * fontSize + padding * 2);
  const x = inCorner ? CORNER_BADGE.right - width / 2 : 0;
  const y = inCorner ? CORNER_BADGE.bottom - height / 2 : 0;
  return { badge, inCorner, x, y, width, height, fontSize };
}

export function drawBadge(
  ctx: CanvasRenderingContext2D,
  box: ReturnType<typeof badgeBox>,
  emoji: TwemojiCache,
) {
  if (!box) return;
  const { badge, x, y, width, height, fontSize } = box;
  const image = isSingleEmoji(badge) ? emoji.get(badge) : null;
  ctx.beginPath();
  ctx.roundRect(x - width / 2, y - height / 2, width, height, height / 2);
  ctx.fillStyle = image ? BADGE_TEXT : BADGE_BG;
  ctx.fill();
  ctx.strokeStyle = image ? BADGE_BG : BADGE_BORDER;
  ctx.lineWidth = BADGE_BORDER_WIDTH;
  ctx.stroke();
  if (image) {
    const inner = height * 0.72;
    ctx.drawImage(image, x - inner / 2, y - inner / 2, inner, inner);
    return;
  }
  ctx.save();
  ctx.scale(1 / TEXT_UNITS, 1 / TEXT_UNITS);
  ctx.font = `600 ${fontSize * TEXT_UNITS}px ${FONT_FAMILY}`;
  ctx.fillStyle = BADGE_TEXT;
  ctx.fillText(badge, x * TEXT_UNITS, (y + fontSize * 0.04) * TEXT_UNITS);
  ctx.restore();
}

// A single atlas and mesh per sheet, allocated only for models with badges.
const SPAN = CORNER_BADGE.maxWidth + 0.12;
const CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const;

export function propBadgeBatch(
  tiles: readonly Tile[],
  states: readonly CardState[],
  emoji: TwemojiCache,
  limit: number,
) {
  const badges = tiles.flatMap((tile, index) => {
    const box = badgeBox(tile);
    return box ? [{ index, box }] : [];
  });
  if (!badges.length) return null;

  const { slots, cols, texture, refreshEmoji } = atlas(
    badges,
    limit,
    SPAN,
    ({ box }) => [box.badge],
    (ctx, { box }) => {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      drawBadge(ctx, { ...box, x: 0, y: 0 }, emoji);
    },
    { emoji, textsOf: ({ box }) => [box.badge] },
  );
  const { geometry, positions } = atlasQuads({ slots, cols }, (i) => {
    const { width, height } = badges[i]!.box;
    return CORNERS.map(([x, y]) => [
      0.5 + (x * (width / 2 + BADGE_BORDER_WIDTH)) / SPAN,
      0.5 - (y * (height / 2 + BADGE_BORDER_WIDTH)) / SPAN,
    ]);
  });
  const mesh = new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.04 }),
  );
  mesh.frustumCulled = false;

  const angles = new T.Euler();
  const rotation = new T.Quaternion();
  const point = new T.Vector3();
  function place(azimuth: number, polar: number) {
    rotation.setFromEuler(angles.set(polar - Math.PI / 2, azimuth, 0, 'YXZ'));
    // Anchor just above the foot, shifting down the screen when seen from above.
    // Depth brings the label in front of its own model without disabling occlusion.
    const rise = 0.32 * Math.sin(polar) - 0.22 * Math.cos(polar);
    const depth = 0.56 + 0.54 * Math.cos(polar) ** 2;
    badges.forEach(({ index, box }, i) => {
      const { x, y, z, scale } = states[index]!;
      CORNERS.forEach(([dx, dy], k) => {
        point
          .set(
            0.49 - box.width / 2 + dx * (box.width / 2 + BADGE_BORDER_WIDTH),
            rise + dy * (box.height / 2 + BADGE_BORDER_WIDTH),
            depth,
          )
          .applyQuaternion(rotation)
          .multiplyScalar(scale);
        positions.setXYZ(4 * i + k, x + point.x, y + point.y, z + point.z);
      });
    });
    positions.needsUpdate = true;
    geometry.boundingSphere = null;
    geometry.boundingBox = null;
  }
  return {
    mesh,
    place,
    owner(hit: T.Intersection) {
      const i = Math.floor(hit.faceIndex! / 2);
      const { index, box } = badges[i]!;
      const { x, y } = hit.uv!;
      // The transparent corners of a pill must not intercept adjacent pieces.
      const dx = Math.abs(((x * cols) % 1) - 0.5) * SPAN;
      const dy = Math.abs(((y * cols) % 1) - 0.5) * SPAN;
      const radius = box.height / 2;
      const distance = Math.hypot(Math.max(0, dx - box.width / 2 + radius), dy);
      return distance <= radius + BADGE_BORDER_WIDTH / 2 ? index : null;
    },
    refreshEmoji,
  };
}
