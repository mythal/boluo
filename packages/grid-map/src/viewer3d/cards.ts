import * as T from 'three';
import { drawTextBlock, textWidthEm } from '../editor/cellText';
import { FONT_FAMILY } from '../editor/layout';
import { BADGE_BG, BADGE_BORDER, BADGE_TEXT } from '../editor/render';
import type { TwemojiCache } from '../editor/twemoji';
import { isSingleEmoji } from '../text';
import { cardFace, cardText, cardTransition, type PlacedCard } from './cardMotion';
import { atlas, contactShadows, disposeMesh, setMaterialOpacity } from './meshes';
import type { Tile } from './projection';
import type { TurnPose } from './hopTurn';
import {
  approach,
  DETAIL_ZOOM,
  overheadness,
  UPRIGHT_POLAR,
  type FocusMode,
  type FrameView,
} from './standing';

const CARD_PAPER = '#fffcf0';
const DRAFT_CARD_PAPER = '#e0f2fe';

const CARD_OUTLINE = { halfW: 0.45, halfH: 0.47, radius: 0.13, border: 0.048 };

// A badge straddles the border, so each face leaves a transparent margin around the card.
const FACE_SPAN = 1.1;
const FACE_MARGIN = (FACE_SPAN - 1) / 2;
const BADGE_BORDER_WIDTH = 0.022;
const CORNER_BADGE = { right: 0.52, bottom: 0.48, height: 0.34, maxWidth: 0.6 };
const CENTER_BADGE = { height: 0.56, maxWidth: 0.8 };

const smoothEdges: T.Material['onBeforeCompile'] = (shader) => {
  const grow = CARD_OUTLINE.border / 2;
  const radius = CARD_OUTLINE.radius + grow;
  const inner = [CARD_OUTLINE.halfW + grow - radius, CARD_OUTLINE.halfH + grow - radius];
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      '#include <common>\nattribute vec2 cardPosition;\nattribute float badgeWidth;\nvarying vec2 vCardPosition;\nvarying float vBadgeWidth;',
    )
    .replace(
      '#include <uv_vertex>',
      '#include <uv_vertex>\nvCardPosition = cardPosition;\nvBadgeWidth = badgeWidth;',
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      '#include <common>\nvarying vec2 vCardPosition;\nvarying float vBadgeWidth;',
    )
    .replace(
      '#include <alphamap_fragment>',
      `vec2 corner = abs(vCardPosition) - vec2(${inner.map((n) => n.toFixed(4)).join(', ')});
      float signedDistance =
        length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - ${radius.toFixed(4)};
      if (vBadgeWidth > 0.0) {
        float badgeRadius = ${(CORNER_BADGE.height / 2).toFixed(4)};
        vec2 fromBadge = vCardPosition -
          vec2(${CORNER_BADGE.right.toFixed(4)} - vBadgeWidth / 2.0, ${CORNER_BADGE.bottom.toFixed(4)} - badgeRadius);
        fromBadge.x = max(abs(fromBadge.x) - (vBadgeWidth / 2.0 - badgeRadius), 0.0);
        float badgeDistance = length(fromBadge) - badgeRadius - ${(BADGE_BORDER_WIDTH / 2).toFixed(4)};
        signedDistance = min(signedDistance, badgeDistance);
      }
      diffuseColor.a *= clamp(0.5 - signedDistance / fwidth(signedDistance), 0.0, 1.0);
      if (diffuseColor.a == 0.0) discard;`,
    );
};

const TEXT_AREA = { width: 0.76, height: 0.62 };
// Canvas rounds glyph positions at sub-pixel font sizes.
const TEXT_UNITS = 100;

function badgeBox(tile: Tile) {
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

function drawBadge(ctx: CanvasRenderingContext2D, tile: Tile, emoji: TwemojiCache) {
  const box = badgeBox(tile);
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

function drawText(ctx: CanvasRenderingContext2D, cell: Tile, emoji: TwemojiCache, paper: string) {
  const inline = cardText(cell);
  if (!inline) return;
  const image = isSingleEmoji(inline) ? emoji.get(inline) : null;
  if (image) {
    const size = TEXT_AREA.height;
    ctx.drawImage(image, -size / 2, -size / 2, size, size);
    return;
  }
  ctx.save();
  ctx.scale(1 / TEXT_UNITS, 1 / TEXT_UNITS);
  drawTextBlock(
    ctx,
    inline,
    { x: 0, y: 0 },
    { width: TEXT_AREA.width * TEXT_UNITS, height: TEXT_AREA.height * TEXT_UNITS },
    { fg: cell.parts?.text?.value.fg ?? null, bg: paper, hasBadge: cell.parts?.badge != null },
  );
  ctx.restore();
}

export interface CardsState {
  readonly fanned: number;
  readonly visibleCards?: readonly PlacedCard[];
}

const UP = new T.Vector3(0, 1, 0);
const ZERO_MATRIX = new T.Matrix4().makeScale(0, 0, 0);

export function popUpCardBatch(
  next: readonly PlacedCard[],
  emoji: TwemojiCache,
  limit: number,
  accent: string,
  isDraft: boolean,
  initial: CardsState,
) {
  const transition = cardTransition(next, initial.visibleCards);
  const { tiles } = transition;

  const paper = isDraft ? DRAFT_CARD_PAPER : CARD_PAPER;
  const { slots, cols, texture, repaint } = atlas(
    tiles,
    limit,
    FACE_SPAN,
    cardFace,
    (ctx, tile) => {
      const edgeBleed = isDraft ? paper : accent;
      ctx.fillStyle = edgeBleed;
      ctx.fillRect(-FACE_SPAN / 2, -FACE_SPAN / 2, FACE_SPAN, FACE_SPAN);
      ctx.beginPath();
      ctx.roundRect(
        -CARD_OUTLINE.halfW,
        -CARD_OUTLINE.halfH,
        CARD_OUTLINE.halfW * 2,
        CARD_OUTLINE.halfH * 2,
        CARD_OUTLINE.radius,
      );
      ctx.fillStyle = paper;
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = CARD_OUTLINE.border;
      if (isDraft) ctx.setLineDash([0.09, 0.06]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(-0.24, -0.47, 0.48, 0.055, 0.025);
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      drawText(ctx, tile, emoji, paper);
      drawBadge(ctx, tile, emoji);
    },
  );

  const missingEmojiBySlot = new Map<number, string[]>();
  const isMissing = (text: string) => isSingleEmoji(text) && !emoji.get(text);
  tiles.forEach((tile, i) => {
    const missing = [cardText(tile), tile.parts?.badge?.value ?? ''].filter(isMissing);
    if (missing.length) missingEmojiBySlot.set(slots[i]!, missing);
  });

  function refreshEmoji() {
    const changed: number[] = [];
    for (const [slot, wasMissing] of missingEmojiBySlot) {
      const missing = wasMissing.filter(isMissing);
      if (missing.length === wasMissing.length) continue;
      changed.push(slot);
      if (missing.length) missingEmojiBySlot.set(slot, missing);
      else missingEmojiBySlot.delete(slot);
    }
    repaint(changed);
  }

  const geometry = new T.BufferGeometry();
  const vertices = new T.BufferAttribute(new Float32Array(tiles.length * 12), 3);
  const indices: number[] = [];
  const uv: number[] = [];
  const cardPosition: number[] = [];
  const badgeWidth: number[] = [];
  slots.forEach((slot, i) => {
    const col = slot % cols;
    const row = Math.floor(slot / cols);
    const badge = badgeBox(tiles[i]!);
    const cornerBadgeWidth = badge?.inCorner ? badge.width : 0;
    for (const [u, v] of [
      [0, 1],
      [1, 1],
      [1, 0],
      [0, 0],
    ] as const) {
      uv.push((col + u) / cols, 1 - (row + v) / cols);
      cardPosition.push((u - 0.5) * FACE_SPAN, (v - 0.5) * FACE_SPAN);
      badgeWidth.push(cornerBadgeWidth);
    }
    const j = i * 4;
    indices.push(j, j + 1, j + 2, j, j + 2, j + 3);
  });
  geometry.setIndex(indices);
  geometry.setAttribute('position', vertices);
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('cardPosition', new T.Float32BufferAttribute(cardPosition, 2));
  geometry.setAttribute('badgeWidth', new T.Float32BufferAttribute(badgeWidth, 1));

  const cardBaseOpacity = isDraft ? 0.68 : 1;
  const cardMat = new T.MeshBasicMaterial({
    map: texture,
    side: T.DoubleSide,
    // NormalBlending spelled out: three.js turns that off for opaque materials.
    blending: T.CustomBlending,
    blendSrcAlpha: T.OneFactor,
  });
  cardMat.forceSinglePass = true;
  cardMat.onBeforeCompile = smoothEdges;
  const cards = new T.Mesh(geometry, cardMat);
  cards.frustumCulled = false;

  const baseBaseOpacity = isDraft ? 0.55 : 1;
  const baseMat = new T.MeshLambertMaterial({
    color: isDraft ? 0x0284c7 : 0x364459,
  });
  const bases = new T.InstancedMesh(
    new T.CylinderGeometry(0.28, 0.34, 0.11, tiles.length > 500 ? 8 : 20),
    baseMat,
    tiles.length,
  );
  const shadows = contactShadows(tiles.length);
  bases.frustumCulled = false;

  const everPinned = [...tiles.keys()].filter(transition.isEverPinned);
  const pins = everPinned.length
    ? new T.InstancedMesh(
        new T.CylinderGeometry(0.022, 0.022, 1, 8),
        new T.MeshBasicMaterial({ color: accent, transparent: true, depthWrite: false }),
        everPinned.length,
      )
    : null;
  if (pins) pins.frustumCulled = false;

  let { fanned } = initial;
  let lastUpright = NaN;

  let lastAzimuth = NaN;
  let lastFacing: TurnPose = { yaw: NaN, lift: 0 };
  let lastPolar = NaN;
  let lastFocusMode: FocusMode | null = null;
  const mat4 = new T.Matrix4();
  const quat = new T.Quaternion();
  const posVec = new T.Vector3();
  const scaleVec = new T.Vector3();
  const dirVec = new T.Vector3();

  function update(frame: FrameView, focusMode: FocusMode, upright: number): boolean {
    const { dt, azimuth, facing: gridFacing, polar, zoom, instant } = frame;
    // Only pinned cards continuously turn with the camera between grid-facing changes.
    const tiltPolar = pins ? polar : Math.min(polar, UPRIGHT_POLAR);
    const fannedTarget = focusMode === 'all' ? 1 : 0;
    const lastFanned = fanned;
    fanned = approach(fanned, fannedTarget, frame);
    const isMoving = transition.isMoving();
    const dirty =
      isMoving ||
      lastUpright !== upright ||
      lastFanned !== fanned ||
      (pins !== null && lastAzimuth !== azimuth) ||
      lastFacing.yaw !== gridFacing.yaw ||
      lastFacing.lift !== gridFacing.lift ||
      lastPolar !== tiltPolar ||
      lastFocusMode !== focusMode;
    lastFocusMode = focusMode;
    lastUpright = upright;
    if (isMoving) transition.advance(instant ? Infinity : dt, upright);
    const animating = fanned !== fannedTarget || transition.isMoving();

    bases.visible = zoom >= DETAIL_ZOOM;
    shadows.visible = bases.visible && focusMode !== 'dimmed';
    if (!dirty) return animating;
    lastAzimuth = azimuth;
    lastFacing = gridFacing;
    lastPolar = tiltPolar;

    const camRightX = Math.cos(azimuth);
    const camRightZ = -Math.sin(azimuth);
    const groundedTilt = (1 - overheadness(polar)) * (Math.PI / 2);
    const cameraFacingTilt = Math.min(Math.PI / 2, polar);

    transition.currentStates.forEach(({ x, y, z, towardCameraRight, lift, pinned, scale }, i) => {
      const floating = pinned * fanned;
      const tilt = upright * T.MathUtils.lerp(groundedTilt, cameraFacingTilt, floating);
      const yaw = T.MathUtils.lerp(gridFacing.yaw, azimuth, floating);
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      const cosTilt = Math.cos(tilt);
      const sinTilt = Math.sin(tilt);

      const halfWidth = (0.39 + 0.05 * sinTilt) * FACE_SPAN * scale;
      const height = (0.78 + 0.22 * sinTilt) * scale;

      const px = x + towardCameraRight * camRightX * floating;
      const hop = gridFacing.lift * upright * (1 - floating) * scale;
      const py = y + lift * floating + hop;
      const pz = z + towardCameraRight * camRightZ * floating;

      const grounded = Math.max(0, 1 - floating * 5);
      const centeringShift = 0.5 * height * cosTilt * (1 - floating);
      const hingeX = px + sin * centeringShift;
      const hingeY = py + 0.06 * sinTilt * grounded * scale;
      const hingeZ = pz + cos * centeringShift;

      const rightX = halfWidth * cos;
      const rightZ = -halfWidth * sin;
      const upX = -height * sin * cosTilt;
      const upY = height * sinTilt;
      const upZ = -height * cos * cosTilt;

      const below = -FACE_MARGIN;
      const above = 1 + FACE_MARGIN;
      const corner = (index: number, side: number, along: number) =>
        vertices.setXYZ(
          i * 4 + index,
          hingeX + rightX * side + upX * along,
          hingeY + upY * along,
          hingeZ + rightZ * side + upZ * along,
        );
      corner(0, -1, below);
      corner(1, 1, below);
      corner(2, 1, above);
      corner(3, -1, above);

      const baseScale = sinTilt * grounded * scale;
      if (baseScale > 0.03) {
        mat4.makeScale(baseScale, baseScale, baseScale).setPosition(px, py + 0.055 * baseScale, pz);
        bases.setMatrixAt(i, mat4);
        mat4.makeScale(baseScale, 1, baseScale).setPosition(px, py - hop + 0.003, pz);
        shadows.setMatrixAt(i, mat4);
      } else {
        bases.setMatrixAt(i, ZERO_MATRIX);
        shadows.setMatrixAt(i, ZERO_MATRIX);
      }
    });

    if (pins) {
      pins.visible = fanned > 0.03;
      if (pins.visible)
        everPinned.forEach((i, k) => {
          const { x, y, z, towardCameraRight, lift, pinned, scale } = transition.currentStates[i]!;
          const floating = pinned * fanned;
          if (floating * scale < 0.03) {
            pins.setMatrixAt(k, ZERO_MATRIX);
            return;
          }
          const dx = towardCameraRight * camRightX * floating;
          const dy = lift * floating;
          const dz = towardCameraRight * camRightZ * floating;
          const len = Math.hypot(dx, dy, dz);
          dirVec.set(dx / len, dy / len, dz / len);
          quat.setFromUnitVectors(UP, dirVec);
          posVec.set(x + dx * 0.5, y + dy * 0.5, z + dz * 0.5);
          scaleVec.set(scale, len, scale);
          mat4.compose(posVec, quat, scaleVec);
          pins.setMatrixAt(k, mat4);
        });
      pins.instanceMatrix.needsUpdate = true;
    }

    shadows.instanceMatrix.needsUpdate = true;
    bases.instanceMatrix.needsUpdate = true;
    bases.boundingSphere = null;
    vertices.needsUpdate = true;
    geometry.boundingSphere = null;
    geometry.boundingBox = null;
    return animating;
  }

  function applyFocusStyle(focusMode: FocusMode) {
    const dim = focusMode === 'dimmed';
    setMaterialOpacity(cardMat, dim ? Math.min(cardBaseOpacity, 0.2) : cardBaseOpacity);
    // Dithers translucent materials.
    cardMat.alphaToCoverage = !cardMat.transparent;
    setMaterialOpacity(baseMat, dim ? Math.min(baseBaseOpacity, 0.16) : baseBaseOpacity);
    if (pins) pins.material.opacity = dim ? 0.1 : 0.85;
  }

  function pick(ray: T.Raycaster) {
    const targets: T.Object3D[] = [cards];
    if (bases.visible) targets.push(bases);
    for (const hit of ray.intersectObjects(targets, false)) {
      const index = hit.object === cards ? Math.floor(hit.faceIndex! / 2) : hit.instanceId!;
      if (!transition.isLeaving(index)) return { tile: tiles[index]!, distance: hit.distance };
    }
    return null;
  }

  function dispose() {
    for (const mesh of [cards, bases, pins, shadows]) if (mesh) disposeMesh(mesh);
  }

  const currentState = (): CardsState => ({
    fanned,
    visibleCards: transition.visibleCards(),
  });

  return {
    meshes: { shadows: [shadows], pins: pins ? [pins] : [], pieces: [cards, bases] },
    update,
    currentState,
    refreshEmoji,
    applyFocusStyle,
    pick,
    dispose,
  };
}
