import * as T from 'three';
import { layoutFor } from '../editor/layout';
import type { TwemojiCache } from '../editor/twemoji';
import { isInside, type Point } from '../model';
import { BatchCache } from './batchCache';
import { cardFace, type PlacedCard } from './cardMotion';
import { popUpCardBatch, type CardsState, type FocusMode } from './cards';
import { boardBase, disposeMesh, prismBatch, setMaterialOpacity, type PrismSpec } from './meshes';
import {
  isCardPiece,
  isHiddenByFog,
  overlapPinOffset,
  stackSheets,
  unit,
  type Board,
  type Projection,
  type Tile,
} from './projection';
import { buildWalls, wallLedgeHeight } from './walls';

// Fog precedes everything that writes no depth, or it would paint over it.
const RENDER_ORDER = { floor: 0, plates: 1, fog: 2, anchors: 3, walls: 4, pins: 5, cards: 6 };

const RISE_STEP_SECONDS = 0.12;
const MAX_TOTAL_RISE_SECONDS = 0.6;

export type Hit = Point & { layer: string | null };

// Module-level because closures from buildTable would keep its whole scope alive with a reused batch.
const disposeMeshes = (meshes: readonly T.Mesh[]) => meshes.forEach(disposeMesh);
const disposeBatch = (batch: { mesh: T.Mesh }) => disposeMesh(batch.mesh);
const disposeBatches = (parts: ReadonlyArray<{ mesh: T.Mesh }>) => parts.forEach(disposeBatch);
const disposeCards = (batch: { dispose(): void }) => batch.dispose();

function anchorBatch(centers: ReadonlyArray<{ x: number; y: number; z: number }>) {
  const dotGeo = new T.CircleGeometry(0.14, 20);
  dotGeo.rotateX(-Math.PI / 2);
  const dotMat = new T.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const dotMesh = new T.InstancedMesh(dotGeo, dotMat, centers.length);
  dotMesh.frustumCulled = false;
  dotMesh.renderOrder = RENDER_ORDER.anchors;

  const ringGeo = new T.RingGeometry(0.2, 0.28, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new T.MeshBasicMaterial({
    color: 0xfef3c7,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  const ringMesh = new T.InstancedMesh(ringGeo, ringMat, centers.length);
  ringMesh.frustumCulled = false;
  ringMesh.renderOrder = RENDER_ORDER.anchors;

  const m = new T.Matrix4();
  centers.forEach((pt, i) => {
    m.makeTranslation(pt.x, pt.y + 0.002, pt.z);
    dotMesh.setMatrixAt(i, m);
    m.makeTranslation(pt.x, pt.y, pt.z);
    ringMesh.setMatrixAt(i, m);
  });
  dotMesh.instanceMatrix.needsUpdate = true;
  ringMesh.instanceMatrix.needsUpdate = true;
  return [dotMesh, ringMesh];
}

interface Solid {
  readonly mesh: T.Mesh<T.BufferGeometry, T.Material>;
  readonly baseOpacity: number;
  readonly tileAt: (hit: T.Intersection) => Tile | undefined;
}

interface SheetBundle {
  readonly id: string;
  readonly isMask: boolean;
  readonly solids: readonly Solid[];
  readonly cards: ReturnType<typeof popUpCardBatch> | null;
  shownMode: FocusMode;
  riseDelay: number;
}

interface LayerState extends CardsState {
  readonly shownMode: FocusMode;
  readonly riseDelay: number;
}

const LYING_FLAT: LayerState = { shownMode: 'dimmed', riseDelay: 0, upright: 0, fanned: 0 };

interface PreviousTable {
  readonly emoji: TwemojiCache;
  readonly batches: BatchCache;
  readonly board: Board;
  layerStates(): ReadonlyMap<string, LayerState>;
  dispose(): void;
}

export function buildTable(data: Projection, emoji: TwemojiCache, previous?: PreviousTable) {
  const previousStates = previous?.layerStates();
  const batches = new BatchCache(previous?.emoji === emoji ? previous.batches : undefined);
  const group = new T.Group();
  const { grid } = data.board;
  const cellsMayHaveShifted = JSON.stringify(previous?.board) !== JSON.stringify(data.board);
  group.add(...batches.takeOrBuild('board', data.board, () => boardBase(data), disposeMeshes));
  const layout = layoutFor(data.board);
  const { width } = data.board;
  const sheetsCount = Math.max(1, data.sheets.length);
  const atlasLimit = Math.max(512, Math.floor(3072 / Math.sqrt(sheetsCount)));

  const { levelTops, placements } = stackSheets(data.sheets);

  const wallBase = (index: number, level: number) =>
    level > 0 ? levelTops.get(index)![level]! : 0.06;

  const surfaces = new Map<string, { y: number; entries: { sheetId: string; tile: Tile }[] }>();
  data.sheets.forEach((sheet, i) => {
    for (const { index, tile, level } of placements[i]!) {
      if (!isCardPiece(tile)) continue;
      const key = `${index}|${level}`;
      let surface = surfaces.get(key);
      if (!surface) {
        surface = { y: levelTops.get(index)![level]!, entries: [] };
        surfaces.set(key, surface);
      }
      if (tile.wallStyle) {
        surface.y = Math.max(surface.y, wallBase(index, level) + wallLedgeHeight(tile.wallStyle));
      }
      surface.entries.push({ sheetId: sheet.id, tile });
    }
  });

  const piecesBySheet = new Map<string, PlacedCard[]>();
  const overlapCenters: Array<{ x: number; y: number; z: number }> = [];

  for (const { y, entries } of surfaces.values()) {
    const isOverlap = entries.length > 1;
    if (isOverlap) {
      const center = entries[0]!.tile.center;
      overlapCenters.push({ x: center.x, y: y + 0.016, z: center.y });
    }
    entries.forEach((entry, order) => {
      const card: PlacedCard = {
        tile: entry.tile,
        state: {
          x: entry.tile.center.x,
          y: y + 0.012 + order * 0.004,
          z: entry.tile.center.y,
          ...overlapPinOffset(order, entries.length),
          pinned: isOverlap ? 1 : 0,
          scale: 1,
        },
      };
      let bucket = piecesBySheet.get(entry.sheetId);
      if (!bucket) {
        bucket = [];
        piecesBySheet.set(entry.sheetId, bucket);
      }
      bucket.push(card);
    });
  }

  const anchorMeshes = overlapCenters.length
    ? batches.takeOrBuild(
        'anchors',
        overlapCenters,
        () => anchorBatch(overlapCenters),
        disposeMeshes,
      )
    : [];
  for (const mesh of anchorMeshes) group.add(mesh);

  const bundles: SheetBundle[] = [];

  for (const [i, sheet] of data.sheets.entries()) {
    const isMask = sheet.kind === 'mask';
    const isDraft = sheet.kind === 'draft';

    const solids: Solid[] = [];
    const addSolid = (solid: Solid, renderOrder: number) => {
      solid.mesh.renderOrder = renderOrder;
      solids.push(solid);
      group.add(solid.mesh);
    };

    const wallBases = new Map<Tile, number>();
    for (const { index, tile, level } of placements[i]!) {
      if (tile.arms.length) wallBases.set(tile, wallBase(index, level));
    }
    if (wallBases.size) {
      const walls = batches.takeOrBuild(
        `walls|${sheet.id}`,
        [
          grid,
          Array.from(wallBases, ([{ x, y, text, parts }, baseY]) => [
            x,
            y,
            text,
            parts?.text?.value.fg,
            baseY,
          ]),
        ],
        () => buildWalls([...wallBases.keys()], (tile) => wallBases.get(tile)!),
        disposeBatches,
      );
      for (const { mesh, parts } of walls) {
        const tileAt = (hit: T.Intersection) => parts[hit.instanceId!]?.cell;
        addSolid({ mesh, baseOpacity: isDraft ? 0.65 : 1, tileAt }, RENDER_ORDER.walls);
      }
    }

    const addPrisms = (
      role: 'floor' | 'plates' | 'fog',
      specs: readonly PrismSpec[],
      roughness: number,
      baseOpacity: number,
    ) => {
      if (!specs.length) return;
      const options = { roughness, limit: atlasLimit };
      const { mesh, faceOwner } = batches.takeOrBuild(
        `${role}|${sheet.id}`,
        [
          grid,
          options,
          specs.map(({ tile, ...look }) => [
            tile.x,
            tile.y,
            look,
            tile.arms.length ? tile.text : '',
          ]),
        ],
        () => prismBatch(specs, options),
        disposeBatch,
      );
      addSolid(
        { mesh, baseOpacity, tileAt: (hit) => faceOwner[hit.faceIndex!] },
        RENDER_ORDER[role],
      );
    };
    if (isMask) {
      const specs = placements[i]!.map(({ tile, y0, height }) => ({
        tile,
        y0,
        height,
        bg: tile.parts!.bg!.value,
        inset: 1.01,
        hatched: true,
      }));
      addPrisms('fog', specs, data.gm ? 0.72 : 0.76, data.gm ? 0.28 : 1);
    } else {
      const baseSpecs: PrismSpec[] = [];
      const stackedSpecs: PrismSpec[] = [];
      for (const { tile, y0, height } of placements[i]!) {
        const bg = tile.parts?.bg?.value;
        if (!bg) continue;
        if (y0 === 0) baseSpecs.push({ tile, y0, height, bg });
        else stackedSpecs.push({ tile, y0, height, bg, inset: 0.94 });
      }
      addPrisms('floor', baseSpecs, 0.88, isDraft ? 0.58 : 1);
      addPrisms('plates', stackedSpecs, 0.85, isDraft ? 0.55 : 1);
    }

    const previousState = previousStates?.get(sheet.id) ?? LYING_FLAT;
    const initial = {
      ...previousState,
      visibleCards: cellsMayHaveShifted
        ? undefined
        : previousState.visibleCards?.filter(({ tile }) => !isHiddenByFog(data, i, tile)),
    };
    const sheetPieces = piecesBySheet.get(sheet.id) ?? [];
    const cards =
      sheetPieces.length || initial.visibleCards?.length
        ? batches.takeOrBuild(
            `cards|${sheet.id}`,
            [
              grid,
              atlasLimit,
              sheet.accent,
              isDraft,
              sheetPieces.map(({ tile, state }) => [tile.x, tile.y, state, ...cardFace(tile)]),
            ],
            () => popUpCardBatch(sheetPieces, emoji, atlasLimit, sheet.accent, isDraft, initial),
            disposeCards,
          )
        : null;
    if (cards) {
      cards.applyFocusStyle(initial.shownMode);
      cards.cards.renderOrder = RENDER_ORDER.cards;
      cards.bases.renderOrder = RENDER_ORDER.cards;
      group.add(cards.cards, cards.bases);
      if (cards.pins) {
        cards.pins.renderOrder = RENDER_ORDER.pins;
        group.add(cards.pins);
      }
    }

    bundles.push({
      id: sheet.id,
      isMask,
      solids,
      cards,
      shownMode: initial.shownMode,
      riseDelay: initial.riseDelay,
    });
  }

  previous?.dispose();

  function showCards(bundle: SheetBundle, mode: FocusMode) {
    bundle.riseDelay = 0;
    bundle.shownMode = mode;
    bundle.cards?.applyFocusStyle(mode);
  }

  function applyFocus(focusLayer: string | null) {
    const rising =
      focusLayer == null
        ? bundles.filter((b) => b.cards && b.shownMode === 'dimmed' && b.riseDelay === 0)
        : [];
    const step = Math.min(
      RISE_STEP_SECONDS,
      MAX_TOTAL_RISE_SECONDS / Math.max(1, rising.length - 1),
    );
    for (const bundle of bundles) {
      const focusMode: FocusMode =
        focusLayer == null ? 'all' : focusLayer === bundle.id ? 'focused' : 'dimmed';
      const maxOpacity = focusMode !== 'dimmed' ? 1 : bundle.isMask ? 0.14 : 0.4;

      const delay = rising.indexOf(bundle) * step;
      const waiting = focusLayer == null && bundle.riseDelay > 0;
      if (delay > 0) bundle.riseDelay = delay;
      else if (!waiting) showCards(bundle, focusMode);
      for (const { mesh, baseOpacity } of bundle.solids) {
        setMaterialOpacity(mesh.material, Math.min(baseOpacity, maxOpacity));
      }
    }
    for (const mesh of anchorMeshes) {
      mesh.visible = focusLayer == null;
    }
  }

  function animate(
    dt: number,
    azimuth: number,
    facing: number,
    polar: number,
    zoom: number,
    instant: boolean,
  ): boolean {
    let moving = false;
    for (const bundle of bundles) {
      if (!bundle.cards) continue;
      if (bundle.riseDelay > 0) {
        if (instant || bundle.riseDelay <= dt) showCards(bundle, 'all');
        else {
          bundle.riseDelay -= dt;
          moving = true;
        }
      }
      if (bundle.cards.update(dt, azimuth, facing, polar, bundle.shownMode, zoom, instant))
        moving = true;
    }
    return moving;
  }

  function pick(ray: T.Raycaster, focusLayer: string | null): Hit | null {
    let nearest = Infinity;
    let found: Hit | null = null;

    for (const bundle of bundles) {
      if (focusLayer != null && bundle.id !== focusLayer) continue;

      const cardHit = bundle.cards?.pick(ray);
      if (cardHit && cardHit.distance < nearest) {
        nearest = cardHit.distance;
        found = { x: cardHit.tile.x, y: cardHit.tile.y, layer: bundle.id };
      }

      for (const { mesh, tileAt } of bundle.solids) {
        for (const hit of ray.intersectObject(mesh, false)) {
          if (hit.distance >= nearest) continue;
          const tile = tileAt(hit);
          if (tile) {
            nearest = hit.distance;
            found = { x: tile.x, y: tile.y, layer: bundle.id };
          }
        }
      }
    }

    if (found) return found;
    const point = ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), new T.Vector3());
    if (!point) return null;
    const cell = layout.cellAt(unit, point.x, point.z);
    return isInside(data.board, cell.x, cell.y) ? { ...cell, layer: focusLayer } : null;
  }

  function layerStates(): Map<string, LayerState> {
    const result = new Map<string, LayerState>();
    for (const { id, cards, shownMode, riseDelay } of bundles) {
      if (cards) result.set(id, { ...cards.currentState(), shownMode, riseDelay });
    }
    return result;
  }

  function surfaceYOf({ x, y }: Point): number {
    if (!isInside(data.board, x, y)) return 0;
    return levelTops.get(y * width + x)?.at(-1) ?? 0;
  }

  const surfaceYAt = (point: Point) => surfaceYOf(layout.cellAt(unit, point.x, point.y));

  function refreshEmoji() {
    for (const bundle of bundles) bundle.cards?.refreshEmoji();
  }

  return {
    group,
    emoji,
    batches,
    applyFocus,
    animate,
    board: data.board,
    layerStates,
    refreshEmoji,
    pick,
    surfaceYOf,
    surfaceYAt,
    dispose: () => batches.dispose(),
  };
}
