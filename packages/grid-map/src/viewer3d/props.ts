import * as T from 'three';
import type { TwemojiCache } from '../editor/twemoji';
import { cellKey } from '../model';
import { propBadgeBatch } from './badges';
import { cardTransition, groupBy, type PlacedCard } from './cardMotion';
import { contactShadows, disposeMesh, setMaterialOpacity } from './meshes';
import { poseTime } from './cameraMotion';
import { noise, propGeometries, propModelOf, type PropPlacement } from './propModels';
import type { Tile } from './projection';
import type { TurnPose } from './hopTurn';
import { springStanding, STANDING_GROUPS, type Spring } from './springStanding';
import {
  DETAIL_ZOOM,
  overheadness,
  standingHeight,
  type FocusMode,
  type FrameView,
} from './standing';

export interface PropsState {
  readonly visibleProps?: readonly PlacedCard[];
  readonly propSprings?: readonly Spring[];
}

const MAX_LEAN = 1.15;
// A leaning model shifts towards the viewer and up to stay in its cell and above the floor.
const LEAN_SHIFT = 0.42;
const LEAN_LIFT = 0.1;

const CHUNK_SIZE = 25;
const CHUNK_THRESHOLD = 512;

// Keep small batches intact. For large ones the same bounding spheres let Three
// skip offscreen chunks and reject whole chunks during pointer raycasts.
function spatialChunks(indices: number[], tiles: readonly Tile[]) {
  if (indices.length <= CHUNK_THRESHOLD) return [indices];
  const chunkOf = (index: number) => {
    const { x, y } = tiles[index]!;
    return cellKey(Math.floor(x / CHUNK_SIZE), Math.floor(y / CHUNK_SIZE));
  };
  return [...groupBy(indices, chunkOf).values()];
}

interface PlaceOptions {
  readonly onlyChanging?: boolean;
  readonly updateShadows?: boolean;
}

export function propBatch(
  next: readonly PlacedCard[],
  placementOf: (tile: Tile) => PropPlacement,
  emoji: TwemojiCache,
  atlasLimit: number,
  isDraft: boolean,
  initialUpright: number,
  initial: PropsState,
) {
  const transition = cardTransition(next, initial.visibleProps);
  const { tiles } = transition;
  const badges = propBadgeBatch(tiles, transition.currentStates, emoji, atlasLimit);
  const shadows = contactShadows(tiles.length);
  const placements = tiles.map(placementOf);
  const groups = tiles.map((tile) => Math.floor(noise(tile, 2) * STANDING_GROUPS));
  const standing = springStanding(initialUpright, initial.propSprings);
  const indicesByModel = groupBy(tiles.keys(), (i) => propModelOf(tiles[i]!)!);

  const animation = new T.Uniform(new T.Vector3());
  const isAnimated = [...indicesByModel.keys()].some(({ animate }) => animate != null);
  const models = Array.from(indicesByModel, ([model, modelIndices]) => {
    const { corners } = tiles[modelIndices[0]!]!;
    const { detailed, overview } = propGeometries(model, corners);
    const translucent = model.surface === 'translucent';
    const shadowDepth = translucent ? 0 : model.stance === 'between walls' ? 0.55 : 0.88;
    const material = model.surface
      ? new T.MeshBasicMaterial({
          vertexColors: true,
          transparent: translucent,
          depthWrite: !translucent,
        })
      : new T.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    model.animate?.(material, animation);
    const meshes = spatialChunks(modelIndices, tiles).map((indices) => {
      const mesh = new T.InstancedMesh(detailed, material, indices.length);
      mesh.frustumCulled = indices.length < modelIndices.length;
      return {
        mesh,
        indices,
        marker: model.stance === 'marker',
        rigid: model.rigid === true,
        leanRadius: model.leanRadius ?? LEAN_LIFT,
        leans: model.front === 'turns and leans',
        turns: indices.some((i) => placements[i]!.facesViewer),
        shadowDepth,
      };
    });
    return { detailed, overview, material, translucent, meshes };
  });
  const instances = models.flatMap(({ meshes }) => meshes);
  const markers = instances.filter(({ marker }) => marker);
  const turning = instances.filter(({ turns }) => turns);
  const leaning = instances.filter(({ leans }) => leans);
  let lastAzimuth = 0;
  let lastPolar = 0;
  let lastOverhead = 0;
  let lastSide: TurnPose = { yaw: 0, lift: 0 };
  const meshes: T.Mesh[] = instances.map(({ mesh }) => mesh);
  if (badges) meshes.push(badges.mesh);
  let distant = false;
  const transform = new T.Object3D();

  function place(
    batches: typeof instances,
    { onlyChanging = false, updateShadows = false }: PlaceOptions,
  ) {
    const poses = standing.poses().map(({ upright, width }) => ({
      heightScale: standingHeight(upright),
      width,
      lean: T.MathUtils.clamp(upright, 0, 1) * lastOverhead * MAX_LEAN,
    }));
    for (const { mesh, indices, marker, rigid, leans, leanRadius, shadowDepth } of batches) {
      let touched = false;
      indices.forEach((i, instance) => {
        if (onlyChanging && !transition.isChanging(i)) return;
        touched = true;
        const { x, y, z, scale } = transition.currentStates[i]!;
        const pose = poses[groups[i]!]!;
        const { heightScale } = pose;
        const width = rigid ? 1 : pose.width;
        const { yaw: ownYaw, size, facesViewer } = placements[i]!;
        const lean = leans && facesViewer ? pose.lean : 0;
        const sideYaw = facesViewer ? lastSide.yaw : 0;
        transform.position.set(x, y, z);
        if (marker) {
          // Keep the punctuation legible from the back and from overhead.
          transform.position.y += 0.6 * scale * heightScale;
          transform.rotation.set(lastPolar - Math.PI / 2 + 0.18, lastAzimuth, 0, 'YXZ');
        } else {
          if (facesViewer) transform.position.y += lastSide.lift * scale * heightScale;
          const shift = LEAN_SHIFT * Math.sin(lean) * size * scale;
          transform.position.x += Math.sin(sideYaw) * shift;
          transform.position.y += leanRadius * Math.sin(lean) * width * size * scale;
          transform.position.z += Math.cos(sideYaw) * shift;
          transform.rotation.set(-lean, sideYaw, 0, 'YXZ');
          transform.rotateY(ownYaw);
        }
        transform.scale.set(width, heightScale, marker ? heightScale : width);
        transform.scale.multiplyScalar(size * scale);
        transform.updateMatrix();
        mesh.setMatrixAt(instance, transform.matrix);

        if (!updateShadows) return;
        const diameter = scale * size;
        transform.position.set(x + 0.04 * diameter, y + 0.003, z - 0.025 * diameter);
        transform.rotation.set(0, sideYaw + ownYaw, 0);
        transform.scale.set(diameter, 1, diameter * shadowDepth);
        transform.updateMatrix();
        shadows.setMatrixAt(i, transform.matrix);
      });
      if (!touched) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.boundingSphere = null;
    }
    if (updateShadows) shadows.instanceMatrix.needsUpdate = true;
  }
  place(instances, { updateShadows: true });

  function update(
    { dt, motion, azimuth, side, polar, zoom, instant }: FrameView,
    focusMode: FocusMode,
    upright: number,
  ): boolean {
    animation.value.set(poseTime(motion.time), motion.rest, motion.settled);
    const overviewScale = zoom < DETAIL_ZOOM;
    shadows.visible = !overviewScale && focusMode !== 'dimmed';
    if (distant !== overviewScale) {
      distant = overviewScale;
      for (const { detailed, overview, meshes } of models) {
        if (!overview) continue;
        for (const { mesh } of meshes) {
          mesh.geometry = distant ? overview : detailed;
          mesh.boundingSphere = null;
        }
      }
    }
    const sideChanged = lastSide.yaw !== side.yaw || lastSide.lift !== side.lift;
    lastSide = side;
    const overhead = overheadness(polar);
    const leanChanged = lastOverhead !== overhead;
    lastOverhead = overhead;
    const turned = lastAzimuth !== azimuth || lastPolar !== polar;
    lastAzimuth = azimuth;
    lastPolar = polar;
    const isMoving = transition.isMoving();
    if (isMoving) transition.advance(instant ? Infinity : dt, upright);

    if (standing.advance(focusMode === 'dimmed' ? 0 : 1, { dt, instant })) {
      place(instances, { updateShadows: isMoving || sideChanged });
    } else {
      if (isMoving) place(instances, { onlyChanging: true, updateShadows: true });
      if (turned) place(markers, {});
      if (sideChanged) place(turning, { updateShadows: true });
      else if (leanChanged) place(leaning, {});
    }
    if (badges && (turned || isMoving)) badges.place(azimuth, polar);
    return transition.isMoving() || standing.isMoving() || (isAnimated && motion.settling);
  }

  function applyFocusStyle(focusMode: FocusMode) {
    const opacity = focusMode === 'dimmed' ? 0.2 : isDraft ? 0.6 : 1;
    if (badges) badges.mesh.material.opacity = opacity;
    for (const { material, translucent } of models) {
      if (translucent) {
        material.opacity = opacity;
        continue;
      }
      setMaterialOpacity(material, opacity);
      // Keeps the far side of a translucent model from showing through.
      material.depthWrite = true;
    }
  }

  function pick(ray: T.Raycaster) {
    for (const hit of ray.intersectObjects(meshes, false)) {
      const index =
        badges && hit.object === badges.mesh
          ? badges.owner(hit)
          : instances.find(({ mesh }) => mesh === hit.object)!.indices[hit.instanceId!]!;
      if (index == null) continue;
      if (!transition.isLeaving(index)) return { tile: tiles[index]!, distance: hit.distance };
    }
    return null;
  }

  return {
    meshes: { shadows: [shadows], pins: [], pieces: meshes },
    update,
    applyFocusStyle,
    refreshEmoji: () => badges?.refreshEmoji(),
    pick,
    currentStateAt: transition.currentStateAt,
    currentState: (): PropsState => ({
      visibleProps: transition.visibleCards(),
      propSprings: standing.springs(),
    }),
    dispose: () => {
      disposeMesh(shadows);
      if (badges) disposeMesh(badges.mesh);
      for (const { detailed, overview, meshes, material } of models) {
        meshes.forEach(({ mesh }) => mesh.dispose());
        detailed.dispose();
        overview?.dispose();
        material.dispose();
      }
    },
  };
}
