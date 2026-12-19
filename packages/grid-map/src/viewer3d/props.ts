import * as T from 'three';
import { cellKey } from '../model';
import { cardTransition, groupBy, type PlacedCard } from './cardMotion';
import { contactShadows, disposeMesh, setMaterialOpacity } from './meshes';
import { propGeometry, propModelOf, type PropPlacement } from './propModels';
import type { Tile } from './projection';
import { DETAIL_ZOOM, standingHeight, type FocusMode, type FrameView } from './standing';

export interface PropsState {
  readonly visibleProps?: readonly PlacedCard[];
}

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
  isDraft: boolean,
  initialUpright: number,
  initial: PropsState,
) {
  const transition = cardTransition(next, initial.visibleProps);
  const { tiles } = transition;
  const shadows = contactShadows(tiles.length);
  const placements = tiles.map(placementOf);
  const indicesByModel = groupBy(tiles.keys(), (i) => propModelOf(tiles[i]!)!);

  const models = Array.from(indicesByModel, ([model, modelIndices]) => {
    const { corners } = tiles[modelIndices[0]!]!;
    const geometry = propGeometry(model, corners);
    const material = model.glows
      ? new T.MeshBasicMaterial({ vertexColors: true })
      : new T.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const meshes = spatialChunks(modelIndices, tiles).map((indices) => {
      const mesh = new T.InstancedMesh(geometry, material, indices.length);
      mesh.frustumCulled = indices.length < modelIndices.length;
      return {
        mesh,
        indices,
        marker: model.stance === 'marker',
        shadowDepth: model.stance === 'between walls' ? 0.55 : 0.88,
      };
    });
    return { geometry, overview: model.overview?.(corners), material, meshes };
  });
  const instances = models.flatMap(({ meshes }) => meshes);
  const markers = instances.filter(({ marker }) => marker);
  let lastAzimuth = 0;
  let lastPolar = 0;
  const meshes = instances.map(({ mesh }) => mesh);
  let distant = false;
  let placedUpright = initialUpright;
  const transform = new T.Object3D();

  function place(
    batches: typeof instances,
    { onlyChanging = false, updateShadows = false }: PlaceOptions,
  ) {
    const heightScale = standingHeight(placedUpright);
    for (const { mesh, indices, marker, shadowDepth } of batches) {
      let touched = false;
      indices.forEach((i, instance) => {
        if (onlyChanging && !transition.isChanging(i)) return;
        touched = true;
        const { x, y, z, scale } = transition.currentStates[i]!;
        const { yaw, size } = placements[i]!;
        transform.position.set(x, y, z);
        if (marker) {
          // Keep the punctuation legible from the back and from overhead.
          transform.position.y += 0.6 * scale * heightScale;
          transform.rotation.set(lastPolar - Math.PI / 2 + 0.18, lastAzimuth, 0, 'YXZ');
        } else transform.rotation.set(0, yaw, 0);
        transform.scale.setScalar(size * scale);
        transform.scale.y *= heightScale;
        if (marker) transform.scale.z *= heightScale;
        transform.updateMatrix();
        mesh.setMatrixAt(instance, transform.matrix);

        if (!updateShadows) return;
        const diameter = scale * size;
        transform.position.set(x + 0.04 * diameter, y + 0.003, z - 0.025 * diameter);
        transform.rotation.set(0, yaw, 0);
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
    { dt, azimuth, polar, zoom, instant }: FrameView,
    focusMode: FocusMode,
    upright: number,
  ): boolean {
    const overviewScale = zoom < DETAIL_ZOOM;
    shadows.visible = !overviewScale && focusMode !== 'dimmed';
    if (distant !== overviewScale) {
      distant = overviewScale;
      for (const { geometry, overview, meshes } of models) {
        if (!overview) continue;
        for (const { mesh } of meshes) {
          mesh.geometry = distant ? overview : geometry;
          mesh.boundingSphere = null;
        }
      }
    }
    const turned = lastAzimuth !== azimuth || lastPolar !== polar;
    lastAzimuth = azimuth;
    lastPolar = polar;
    const isMoving = transition.isMoving();
    if (isMoving) transition.advance(instant ? Infinity : dt, upright);

    if (upright !== placedUpright) {
      placedUpright = upright;
      place(instances, { updateShadows: isMoving });
    } else {
      if (isMoving) place(instances, { onlyChanging: true, updateShadows: true });
      if (turned) place(markers, {});
    }
    return transition.isMoving();
  }

  function applyFocusStyle(focusMode: FocusMode) {
    const baseOpacity = isDraft ? 0.6 : 1;
    for (const { material } of models) {
      setMaterialOpacity(
        material,
        focusMode === 'dimmed' ? Math.min(baseOpacity, 0.2) : baseOpacity,
      );
      // Keeps the far side of a translucent model from showing through.
      material.depthWrite = true;
    }
  }

  function pick(ray: T.Raycaster) {
    for (const hit of ray.intersectObjects(meshes, false)) {
      const { indices } = instances.find(({ mesh }) => mesh === hit.object)!;
      const index = indices[hit.instanceId!]!;
      if (!transition.isLeaving(index)) return { tile: tiles[index]!, distance: hit.distance };
    }
    return null;
  }

  return {
    meshes: { shadows: [shadows], pins: [], pieces: meshes },
    update,
    applyFocusStyle,
    pick,
    currentState: (): PropsState => ({ visibleProps: transition.visibleCards() }),
    dispose: () => {
      disposeMesh(shadows);
      for (const { geometry, overview, meshes, material } of models) {
        meshes.forEach(({ mesh }) => mesh.dispose());
        geometry.dispose();
        overview?.dispose();
        material.dispose();
      }
    },
  };
}
