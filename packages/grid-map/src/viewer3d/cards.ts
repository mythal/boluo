import * as T from 'three';
import { drawTextBlock } from '../editor/cellText';
import type { TwemojiCache } from '../editor/twemoji';
import { isSingleEmoji } from '../text';
import { BADGE_BORDER_WIDTH, CORNER_BADGE, TEXT_UNITS, badgeBox, drawBadge } from './badges';
import { cardFace, cardText, cardTransition, shortestTurn, type PlacedCard } from './cardMotion';
import { atlas, atlasQuads, contactShadows, disposeMesh, setMaterialOpacity } from './meshes';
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
const FACE_CORNERS = [
  [0, 1],
  [1, 1],
  [1, 0],
  [0, 0],
] as const;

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
      if (!gl_FrontFacing) {
        float gray = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(gray), 0.85) * vec3(0.62, 0.66, 0.74);
      }
      diffuseColor.a *= clamp(0.5 - signedDistance / fwidth(signedDistance), 0.0, 1.0);
      if (diffuseColor.a == 0.0) discard;`,
    );
};

const TEXT_AREA = { width: 0.76, height: 0.62 };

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

const LEAST_SHOWN_ANGLE = (15 * Math.PI) / 180;

/** Stays on the side of edge-on that it was on. */
function shortOfEdgeOn(yaw: number, azimuth: number): number {
  const fromViewer = shortestTurn(azimuth, yaw);
  const pastEdge = Math.abs(fromViewer) - Math.PI / 2;
  if (Math.abs(pastEdge) >= LEAST_SHOWN_ANGLE) return yaw;
  const shown = Math.PI / 2 + (pastEdge < 0 ? -LEAST_SHOWN_ANGLE : LEAST_SHOWN_ANGLE);
  return azimuth + (fromViewer < 0 ? -shown : shown);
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
  const { slots, cols, texture, refreshEmoji } = atlas(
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
      drawBadge(ctx, badgeBox(tile), emoji);
    },
    { emoji, textsOf: (tile) => [cardText(tile), tile.parts?.badge?.value ?? ''] },
  );

  const { geometry, positions: vertices } = atlasQuads({ slots, cols }, () => FACE_CORNERS);
  const cardPosition: number[] = [];
  const badgeWidth: number[] = [];
  for (const tile of tiles) {
    const badge = badgeBox(tile);
    const cornerBadgeWidth = badge?.inCorner ? badge.width : 0;
    for (const [u, v] of FACE_CORNERS) {
      cardPosition.push((u - 0.5) * FACE_SPAN, (v - 0.5) * FACE_SPAN);
      badgeWidth.push(cornerBadgeWidth);
    }
  }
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
  const shortOfEdgeOnYaws: number[] = [];
  const edgeOnClampMoved = (azimuth: number) =>
    transition.currentStates.some(
      ({ turnedToYaw, yaw }, i) =>
        turnedToYaw > 0 && shortOfEdgeOn(yaw, azimuth) !== shortOfEdgeOnYaws[i],
    );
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
    const tiltPolar = pins ? polar : Math.min(polar, UPRIGHT_POLAR);
    const fannedTarget = focusMode === 'all' ? 1 : 0;
    const lastFanned = fanned;
    fanned = approach(fanned, fannedTarget, frame);
    const isMoving = transition.isMoving();
    const dirty =
      isMoving ||
      lastUpright !== upright ||
      lastFanned !== fanned ||
      (lastAzimuth !== azimuth && (pins !== null || edgeOnClampMoved(azimuth))) ||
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

    transition.currentStates.forEach((state, i) => {
      const { x, y, z, towardCameraRight, lift, pinned, scale, turnedToYaw } = state;
      const floating = pinned * fanned;
      const tilt = upright * T.MathUtils.lerp(groundedTilt, cameraFacingTilt, floating);
      const standing = Math.sin(tilt);
      shortOfEdgeOnYaws[i] = shortOfEdgeOn(state.yaw, azimuth);
      const shownYaw = state.yaw + shortestTurn(state.yaw, shortOfEdgeOnYaws[i]) * standing;
      const towardFacing = shortestTurn(gridFacing.yaw, shownYaw) * turnedToYaw;
      const groundedYaw = gridFacing.yaw + towardFacing;
      const yaw = groundedYaw + shortestTurn(groundedYaw, azimuth) * floating;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      const cosTilt = Math.cos(tilt);

      const halfWidth = (0.39 + 0.05 * standing) * FACE_SPAN * scale;
      const height = (0.78 + 0.22 * standing) * scale;

      const px = x + towardCameraRight * camRightX * floating;
      const hop = gridFacing.lift * upright * (1 - floating) * (1 - turnedToYaw) * scale;
      const py = y + lift * floating + hop;
      const pz = z + towardCameraRight * camRightZ * floating;

      const grounded = Math.max(0, 1 - floating * 5);
      const centeringShift = 0.5 * height * cosTilt * (1 - floating);
      const hingeX = px + sin * centeringShift;
      const hingeY = py + 0.06 * standing * grounded * scale;
      const hingeZ = pz + cos * centeringShift;

      const rightX = halfWidth * cos;
      const rightZ = -halfWidth * sin;
      const upX = -height * sin * cosTilt;
      const upY = height * standing;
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

      const baseScale = standing * grounded * scale;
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
    currentStateAt: transition.currentStateAt,
    refreshEmoji,
    applyFocusStyle,
    pick,
    dispose,
  };
}
