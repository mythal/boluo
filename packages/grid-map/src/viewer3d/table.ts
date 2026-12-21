import * as T from 'three';
import { layoutFor } from '../editor/layout';
import { facingColor } from '../editor/halo';
import type { TwemojiCache } from '../editor/twemoji';
import { samePoint } from '../geometry';
import { isInside, type Point } from '../model';
import { BatchCache } from './batchCache';
import { cardFace, type PlacedCard } from './cardMotion';
import { popUpCardBatch, type CardsState } from './cards';
import { type FacingMark, facingMarkBatch } from './facingMarks';
import { boardBase, disposeMesh, prismBatch, setMaterialOpacity, type PrismSpec } from './meshes';
import { propModelOf, propPlacer } from './propModels';
import { propBatch, type PropsState } from './props';
import {
  isCardPiece,
  facingYaw,
  isHiddenByFog,
  overlapPinOffset,
  stackSheets,
  unit,
  type Board,
  type Projection,
  type Tile,
} from './projection';
import { approach, UPRIGHT_HEIGHT, type FocusMode, type FrameView } from './standing';
import { buildWalls, wallLedgeHeight } from './walls';

// Fog precedes everything that writes no depth, or it would paint over it.
const RENDER_ORDER = {
  floor: 0,
  plates: 1,
  fog: 2,
  facings: 3,
  shadows: 4,
  anchors: 5,
  walls: 6,
  pins: 7,
  pieces: 8,
};

const RISE_STEP_SECONDS = 0.12;
const MAX_TOTAL_RISE_SECONDS = 0.6;

export type Hit = Point & {
  layer: string | null;
  movable: boolean;
};

// Module-level because closures from buildTable would keep its whole scope alive with a reused batch.
const disposeMeshes = (meshes: readonly T.Mesh[]) => meshes.forEach(disposeMesh);
const disposeBatch = (batch: { mesh: T.Mesh }) => disposeMesh(batch.mesh);
const disposeWalls = ({ batches }: ReturnType<typeof buildWalls>) => batches.forEach(disposeBatch);
const disposePieces = (batch: { dispose(): void }) => batch.dispose();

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

/** Kept out of solids, which are picked and write depth once opaque. */
type FacingMarks = Omit<Solid, 'tileAt'>;

interface SheetBundle {
  readonly id: string;
  readonly isMask: boolean;
  readonly solids: readonly Solid[];
  readonly facings: readonly FacingMarks[];
  readonly cards: ReturnType<typeof popUpCardBatch> | null;
  readonly props: ReturnType<typeof propBatch> | null;
  readonly walls: ReturnType<typeof buildWalls> | null;
  shownMode: FocusMode;
  riseDelay: number;
  upright: number;
}

const hasStandingParts = ({ cards, props, walls }: SheetBundle) => !!(cards ?? props ?? walls);

interface LayerState extends CardsState, PropsState {
  readonly upright: number;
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

const HELD_CLEARANCE = 0.4;
const BARE_BOARD_WALL_BASE = 0.06;
const HELD_GROUND_PLATE = { y0: -0.05, height: 0.04, inset: 0.94 };
/** A piece that the held one would replace shrinks, so that the two do not read as a stack. */
const GIVING_WAY_SCALE = 0.5;
const FACING_MARK_CLEARANCE = 0.006;

export type LayerCell = Point & { layer: string };

export const GROUND = new T.Plane(new T.Vector3(0, 1, 0), 0);

/** Nothing changes on the map before it lands. */
export type HeldPiece = LayerCell & { over: Point };

export function buildTable(
  data: Projection,
  emoji: TwemojiCache,
  previous?: PreviousTable,
  held: HeldPiece | null = null,
) {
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

  // Walls stand on the ground of their level, and at floor height on the bare board.
  const wallBase = (index: number, level: number) =>
    Math.max(levelTops.get(index)![level]!, BARE_BOARD_WALL_BASE);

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

  const heldTile = held
    ? data.sheets.find(({ id }) => id === held.layer)?.tiles.get(held.y * width + held.x)
    : undefined;
  const heldBg = heldTile?.parts?.bg?.value;
  const heldGround =
    heldTile && heldBg
      ? batches.takeOrBuild(
          'heldGround',
          [grid, heldTile.x, heldTile.y, heldBg],
          () => prismBatch([{ tile: heldTile, bg: heldBg, ...HELD_GROUND_PLATE }], 256, false),
          disposeBatch,
        ).mesh
      : null;

  const facingMarkOf = (tile: Tile, floorColor: string | null, y: number): FacingMark | null =>
    tile.facing && {
      tile,
      facing: tile.facing,
      color: facingColor(tile.parts?.facing?.value.fg ?? null, floorColor),
      y,
    };
  const heldPlateTop = heldGround ? HELD_GROUND_PLATE.y0 + HELD_GROUND_PLATE.height : 0;
  const heldFacingMark = heldTile
    ? facingMarkOf(heldTile, heldBg ?? null, heldPlateTop + FACING_MARK_CLEARANCE)
    : null;
  const heldFacing = heldFacingMark
    ? batches.takeOrBuild(
        'heldFacing',
        [grid, heldTile?.x, heldTile?.y, heldFacingMark],
        () => facingMarkBatch(grid, [heldFacingMark]),
        disposeMesh,
      )
    : null;

  /** The held piece lands on its own layer, and takes the place of what that layer has there. */
  const givesWay = (sheetId: string, tile: Tile) =>
    held?.layer === sheetId && samePoint(held.over, tile);

  /** Over whatever the cell has: the fog, and the pieces that stand there. */
  const heldOver = (cell: Point) => {
    const index = cell.y * width + cell.x;
    const { center } = data.cells[index]!;
    let top = surfaceYOf(cell);
    for (const level of (levelTops.get(index) ?? []).keys()) {
      const surface = surfaces.get(`${index}|${level}`);
      if (!surface) continue;
      const others = surface.entries.filter(({ tile }) => tile !== heldTile).length;
      if (others === 0) continue;
      const lift = overlapPinOffset(others - 1, others).lift;
      top = Math.max(top, surface.y + lift + UPRIGHT_HEIGHT);
    }
    return { x: center.x, y: top + HELD_CLEARANCE, z: center.y };
  };

  const placementOf = propPlacer(grid, data.sheets);
  const cardsBySheet = new Map<string, PlacedCard[]>();
  const propsBySheet = new Map<string, PlacedCard[]>();
  const overlapCenters: Array<{ x: number; y: number; z: number }> = [];

  for (const { y, entries } of surfaces.values()) {
    const isOverlap = entries.length > 1;
    if (isOverlap) {
      const center = entries[0]!.tile.center;
      overlapCenters.push({ x: center.x, y: y + 0.016, z: center.y });
    }
    entries.forEach((entry, order) => {
      const isBottomModel = order === 0 && propModelOf(entry.tile) != null;
      const isPinned = isOverlap && !isBottomModel;
      const over = entry.tile === heldTile ? held?.over : undefined;
      const yaw = isBottomModel ? placementOf(entry.tile).yaw : facingYaw(grid, entry.tile);
      const turn = { turnedToYaw: yaw == null ? 0 : 1, yaw: yaw ?? 0 };
      const card: PlacedCard = {
        tile: entry.tile,
        isHeld: over != null,
        state: over
          ? { ...heldOver(over), ...overlapPinOffset(0, 1), pinned: 0, scale: 1, ...turn }
          : {
              x: entry.tile.center.x,
              y: y + 0.012 + order * 0.004,
              z: entry.tile.center.y,
              ...overlapPinOffset(order, isPinned ? entries.length : 1),
              pinned: isPinned ? 1 : 0,
              scale: givesWay(entry.sheetId, entry.tile) ? GIVING_WAY_SCALE : 1,
              ...turn,
            },
      };
      const piecesBySheet = isBottomModel ? propsBySheet : cardsBySheet;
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

  const addPieces = (meshes: Record<'shadows' | 'pins' | 'pieces', readonly T.Mesh[]>) => {
    for (const role of ['shadows', 'pins', 'pieces'] as const)
      for (const mesh of meshes[role]) {
        mesh.renderOrder = RENDER_ORDER[role];
        group.add(mesh);
      }
  };

  for (const [i, sheet] of data.sheets.entries()) {
    const isMask = sheet.kind === 'mask';
    const isDraft = sheet.kind === 'draft';
    const previousState = previousStates?.get(sheet.id) ?? LYING_FLAT;

    const solids: Solid[] = [];
    const addSolid = (solid: Solid, renderOrder: number) => {
      solid.mesh.renderOrder = renderOrder;
      solids.push(solid);
      group.add(solid.mesh);
    };

    const facings: FacingMarks[] = [];
    const addFacings = (mesh: FacingMarks['mesh'], baseOpacity: number) => {
      mesh.renderOrder = RENDER_ORDER.facings;
      facings.push({ mesh, baseOpacity });
      group.add(mesh);
    };

    const wallBases = new Map<Tile, number>();
    for (const { index, tile, level } of placements[i]!) {
      if (tile.arms.length) wallBases.set(tile, wallBase(index, level));
    }
    let walls: ReturnType<typeof buildWalls> | null = null;
    if (wallBases.size) {
      walls = batches.takeOrBuild(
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
        () => buildWalls(wallBases, previousState.upright),
        disposeWalls,
      );
      for (const { mesh, parts } of walls.batches) {
        const tileAt = (hit: T.Intersection) => parts[hit.instanceId!]?.cell;
        addSolid({ mesh, baseOpacity: isDraft ? 0.65 : 1, tileAt }, RENDER_ORDER.walls);
      }
    }

    const addPrisms = (
      role: 'floor' | 'plates' | 'fog',
      specs: readonly PrismSpec[],
      baseOpacity: number,
    ) => {
      if (!specs.length) return;
      const { mesh, faceOwner } = batches.takeOrBuild(
        `${role}|${sheet.id}`,
        [
          grid,
          atlasLimit,
          specs.map(({ tile, ...look }) => [
            tile.x,
            tile.y,
            look,
            tile.arms.length ? tile.text : '',
          ]),
        ],
        () => prismBatch(specs, atlasLimit, role !== 'fog'),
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
      addPrisms('fog', specs, data.gm ? 0.28 : 1);
    } else {
      const baseSpecs: PrismSpec[] = [];
      const stackedSpecs: PrismSpec[] = [];
      for (const { tile, y0, height } of placements[i]!) {
        const bg = tile.parts?.bg?.value;
        // A held piece has taken the ground of its cell along.
        if (!bg || tile === heldTile) continue;
        if (y0 === 0) baseSpecs.push({ tile, y0, height, bg });
        else stackedSpecs.push({ tile, y0, height, bg });
      }
      addPrisms('floor', baseSpecs, isDraft ? 0.58 : 1);
      addPrisms('plates', stackedSpecs, isDraft ? 0.55 : 1);
      const marks: FacingMark[] = [];
      for (const { index, tile, level, floorColor } of placements[i]!) {
        if (tile === heldTile) continue;
        const y = levelTops.get(index)![level]! + FACING_MARK_CLEARANCE;
        const mark = facingMarkOf(tile, floorColor, y);
        if (mark) marks.push(mark);
      }
      const baseOpacity = isDraft ? 0.6 : 1;
      if (marks.length) {
        const mesh = batches.takeOrBuild(
          `facings|${sheet.id}`,
          [grid, marks.map(({ tile, ...look }) => [tile.x, tile.y, look])],
          () => facingMarkBatch(grid, marks),
          disposeMesh,
        );
        addFacings(mesh, baseOpacity);
      }
      if (heldFacing && sheet.id === held?.layer) addFacings(heldFacing, baseOpacity);
      if (heldGround && sheet.id === held?.layer) {
        const solid = {
          mesh: heldGround,
          baseOpacity: isDraft ? 0.55 : 1,
          tileAt: () => undefined,
        };
        addSolid(solid, RENDER_ORDER.plates);
      }
    }

    const stillVisible = (pieces: readonly PlacedCard[] | undefined) =>
      cellsMayHaveShifted ? undefined : pieces?.filter(({ tile }) => !isHiddenByFog(data, i, tile));
    const initial = {
      ...previousState,
      visibleCards: stillVisible(previousState.visibleCards),
      visibleProps: stillVisible(previousState.visibleProps),
    };
    const sheetCards = cardsBySheet.get(sheet.id) ?? [];
    const cards =
      sheetCards.length || initial.visibleCards?.length
        ? batches.takeOrBuild(
            `cards|${sheet.id}`,
            [
              grid,
              atlasLimit,
              sheet.accent,
              isDraft,
              sheetCards.map(({ tile, state }) => [tile.x, tile.y, state, ...cardFace(tile)]),
            ],
            () => popUpCardBatch(sheetCards, emoji, atlasLimit, sheet.accent, isDraft, initial),
            disposePieces,
          )
        : null;
    if (cards) {
      cards.applyFocusStyle(initial.shownMode);
      addPieces(cards.meshes);
    }

    const sheetProps = propsBySheet.get(sheet.id) ?? [];
    const props =
      sheetProps.length || initial.visibleProps?.length
        ? batches.takeOrBuild(
            `props|${sheet.id}`,
            [
              grid,
              isDraft,
              atlasLimit,
              sheetProps.map(({ tile, state }) => [
                tile.x,
                tile.y,
                state,
                tile.inline,
                tile.parts?.badge?.value,
                placementOf(tile),
              ]),
            ],
            () =>
              propBatch(
                sheetProps,
                placementOf,
                emoji,
                atlasLimit,
                isDraft,
                initial.upright,
                initial,
              ),
            disposePieces,
          )
        : null;
    if (props) {
      props.applyFocusStyle(initial.shownMode);
      addPieces(props.meshes);
    }

    bundles.push({
      id: sheet.id,
      isMask,
      solids,
      facings,
      cards,
      props,
      walls,
      shownMode: initial.shownMode,
      riseDelay: initial.riseDelay,
      upright: initial.upright,
    });
  }

  const heldBundle = bundles.find(({ id }) => id === held?.layer);
  function carryHeldGround() {
    if (!heldTile || !held) return;
    const state =
      heldBundle?.cards?.currentStateAt(held) ?? heldBundle?.props?.currentStateAt(held);
    if (!state) return;
    const { center } = heldTile;
    for (const mesh of [heldGround, heldFacing]) {
      mesh?.position.set(state.x - center.x, state.y, state.z - center.y);
    }
  }

  previous?.dispose();

  function showPieces(bundle: SheetBundle, mode: FocusMode) {
    bundle.riseDelay = 0;
    bundle.shownMode = mode;
    bundle.cards?.applyFocusStyle(mode);
    bundle.props?.applyFocusStyle(mode);
  }

  function applyFocus(focusLayer: string | null) {
    const rising =
      focusLayer == null
        ? bundles.filter(
            (b) => hasStandingParts(b) && b.shownMode === 'dimmed' && b.riseDelay === 0,
          )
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
      else if (!waiting) showPieces(bundle, focusMode);
      for (const { mesh, baseOpacity } of bundle.solids) {
        setMaterialOpacity(mesh.material, Math.min(baseOpacity, maxOpacity));
      }
      for (const { mesh, baseOpacity } of bundle.facings) {
        mesh.material.opacity = Math.min(baseOpacity, maxOpacity);
      }
    }
    for (const mesh of anchorMeshes) {
      mesh.visible = focusLayer == null;
    }
  }

  function animate(frame: FrameView): boolean {
    const { dt, instant } = frame;
    let moving = false;
    for (const bundle of bundles) {
      if (!hasStandingParts(bundle)) continue;
      if (bundle.riseDelay > 0) {
        if (instant || bundle.riseDelay <= dt) showPieces(bundle, 'all');
        else {
          bundle.riseDelay -= dt;
          moving = true;
        }
      }
      const { cards, props, walls, shownMode } = bundle;
      const uprightTarget = shownMode === 'dimmed' ? 0 : 1;
      bundle.upright = approach(bundle.upright, uprightTarget, frame);
      if (bundle.upright !== uprightTarget) moving = true;
      if (cards?.update(frame, shownMode, bundle.upright)) moving = true;
      if (props?.update(frame, shownMode, bundle.upright)) moving = true;
      walls?.update(bundle.upright);
    }
    carryHeldGround();
    return moving;
  }

  function pick(ray: T.Raycaster, focusLayer: string | null): Hit | null {
    let nearest = Infinity;
    let found: Hit | null = null;

    for (const bundle of bundles) {
      if (focusLayer != null && bundle.id !== focusLayer) continue;

      for (const pieceHit of [bundle.cards?.pick(ray), bundle.props?.pick(ray)]) {
        if (!pieceHit || pieceHit.distance >= nearest) continue;
        nearest = pieceHit.distance;
        const { x, y, arms } = pieceHit.tile;
        // The badge of a wall is part of the wall, which stays where it is built.
        found = { x, y, layer: bundle.id, movable: arms.length === 0 && !bundle.isMask };
      }

      for (const { mesh, tileAt } of bundle.solids) {
        for (const hit of ray.intersectObject(mesh, false)) {
          if (hit.distance >= nearest) continue;
          const tile = tileAt(hit);
          if (tile) {
            nearest = hit.distance;
            found = { x: tile.x, y: tile.y, layer: bundle.id, movable: false };
          }
        }
      }
    }

    if (found) return found;
    const point = ray.ray.intersectPlane(GROUND, new T.Vector3());
    if (!point) return null;
    const cell = cellAt(point.x, point.z);
    return cell && { ...cell, layer: focusLayer, movable: false };
  }

  function cellAt(x: number, z: number): Point | null {
    const cell = layout.cellAt(unit, x, z);
    return isInside(data.board, cell.x, cell.y) ? cell : null;
  }

  function layerStates(): Map<string, LayerState> {
    const result = new Map<string, LayerState>();
    for (const bundle of bundles) {
      if (!hasStandingParts(bundle)) continue;
      const { id, cards, props, shownMode, riseDelay, upright } = bundle;
      result.set(id, {
        ...LYING_FLAT,
        ...cards?.currentState(),
        ...props?.currentState(),
        shownMode,
        riseDelay,
        upright,
      });
    }
    return result;
  }

  function surfaceYOf({ x, y }: Point): number {
    if (!isInside(data.board, x, y)) return 0;
    return levelTops.get(y * width + x)?.at(-1) ?? 0;
  }

  const surfaceYAt = (point: Point) => surfaceYOf(layout.cellAt(unit, point.x, point.y));

  function refreshEmoji() {
    for (const { cards, props } of bundles) {
      cards?.refreshEmoji();
      props?.refreshEmoji();
    }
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
    cellAt,
    surfaceYOf,
    surfaceYAt,
    dispose: () => batches.dispose(),
  };
}
