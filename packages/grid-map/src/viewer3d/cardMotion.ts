import { samePoint } from '../geometry';
import type { Point } from '../model';
import type { PinOffset, Tile } from './projection';

export interface CardState extends PinOffset {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly pinned: number;
  readonly scale: number;
  readonly turnedToYaw: number;
  readonly yaw: number;
}

export const shortestTurn = (from: number, to: number): number => {
  const turn = (to - from) % (Math.PI * 2);
  return turn > Math.PI ? turn - Math.PI * 2 : turn < -Math.PI ? turn + Math.PI * 2 : turn;
};

export interface PlacedCard {
  readonly tile: Tile;
  readonly state: CardState;
  readonly isHeld?: boolean;
}

export const cardText = ({ arms, inline }: Tile): string => (arms.length ? '' : inline);

export const cardFace = (tile: Tile) => [
  cardText(tile),
  tile.parts?.text?.value.fg,
  tile.parts?.badge?.value,
];

export function groupBy<T, K>(items: Iterable<T>, keyOf: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

const MAX_COMPARISONS_PER_FACE = 4096;

export function matchCards(previous: readonly PlacedCard[], next: readonly PlacedCard[]) {
  const unclaimed = new Set(previous);
  const origins = new Map<PlacedCard, PlacedCard>();
  const faces = new Map<Tile, string>();
  const face = ({ tile }: PlacedCard) => {
    let key = faces.get(tile);
    if (key == null) faces.set(tile, (key = JSON.stringify(cardFace(tile))));
    return key;
  };
  const cell = ({ tile }: PlacedCard) => `${tile.x},${tile.y}`;
  const cellAndFace = (card: PlacedCard) => `${cell(card)}|${face(card)}`;

  const claimBy = (
    keyOf: (card: PlacedCard) => string,
    choose: (candidates: PlacedCard[], card: PlacedCard) => PlacedCard | undefined,
    maxComparisons = Infinity,
  ) => {
    const candidatesByKey = groupBy(unclaimed, keyOf);
    const unmatched = next.filter((card) => !origins.has(card));
    for (const [key, cards] of groupBy(unmatched, keyOf)) {
      const candidates = candidatesByKey.get(key) ?? [];
      if (candidates.length * cards.length > maxComparisons) continue;
      for (const card of cards) {
        const origin = choose(
          candidates.filter((old) => unclaimed.has(old)),
          card,
        );
        if (!origin) break;
        origins.set(card, origin);
        unclaimed.delete(origin);
      }
    }
  };
  const first = (candidates: PlacedCard[]) => candidates[0];
  const nearest = (candidates: PlacedCard[], { state }: PlacedCard) => {
    const distance = (old: PlacedCard) => Math.hypot(old.state.x - state.x, old.state.z - state.z);
    return candidates.reduce<PlacedCard | undefined>(
      (best, old) => (best && distance(best) <= distance(old) ? best : old),
      undefined,
    );
  };

  claimBy(cellAndFace, first);
  claimBy(face, nearest, MAX_COMPARISONS_PER_FACE);
  claimBy(cell, first);
  return { origins, leaving: [...unclaimed] };
}

export const TRANSITION_SECONDS = 0.28;
const HELD_SPEEDUP = 1.8;
/** A held piece is already in the air, so it hops lower. */
const HELD_HOP_SCALE = 0.6;

const vanished = (state: CardState): CardState => ({ ...state, scale: 0 });

const ease = (t: number) => t * t * (3 - 2 * t);

function hopHeight(start: CardState, end: CardState): number {
  const distance = Math.hypot(end.x - start.x, end.z - start.z);
  return distance > 0.3 ? Math.min(0.6, 0.2 + distance * 0.06) : 0;
}

const isSameState = (a: CardState, b: CardState): boolean =>
  a === b || (Object.keys(a) as (keyof CardState)[]).every((key) => a[key] === b[key]);

function interpolate(start: CardState, end: CardState, t: number, hop: number): CardState {
  const mix = (key: keyof CardState) => start[key] * (1 - t) + end[key] * t;
  return {
    x: mix('x'),
    y: mix('y') + hop * Math.sin(Math.PI * t),
    z: mix('z'),
    towardCameraRight: mix('towardCameraRight'),
    lift: mix('lift'),
    pinned: mix('pinned'),
    scale: mix('scale'),
    turnedToYaw: mix('turnedToYaw'),
    yaw: mix('yaw'),
  };
}

interface Move {
  readonly tile: Tile;
  readonly start: CardState;
  readonly end: CardState;
  readonly isLeaving: boolean;
  readonly isHeld?: boolean;
}

const SAME_YAW = 1e-6;

/** A piece keeps the way it faces while it turns to or from the viewer. */
function turningTheShortWay(start: CardState, end: CardState) {
  if (end.turnedToYaw === 0) return { start, end: { ...end, yaw: start.yaw } };
  if (start.turnedToYaw === 0) return { start: { ...start, yaw: end.yaw }, end };
  const turn = shortestTurn(start.yaw, end.yaw);
  return { start, end: { ...end, yaw: Math.abs(turn) < SAME_YAW ? start.yaw : start.yaw + turn } };
}

function planMoves(previous: readonly PlacedCard[], next: readonly PlacedCard[]): Move[] {
  const { origins, leaving } = matchCards(previous, next);
  return [
    ...next.map((card) => {
      const origin = origins.get(card)?.state;
      return {
        tile: card.tile,
        ...(origin
          ? turningTheShortWay(origin, card.state)
          : { start: vanished(card.state), end: card.state }),
        isLeaving: false,
        isHeld: card.isHeld,
      };
    }),
    ...leaving.map(({ tile, state }) => ({
      tile,
      start: state,
      end: vanished(state),
      isLeaving: true,
    })),
  ];
}

const stayInPlace = ({ tile, state }: PlacedCard): Move => ({
  tile,
  start: state,
  end: state,
  isLeaving: false,
});

export function cardTransition(next: readonly PlacedCard[], previous?: readonly PlacedCard[]) {
  const moves = previous ? planMoves(previous, next) : next.map(stayInPlace);
  const states = moves.map(({ start }) => start);
  const changes = moves.map(({ start, end }) => !isSameState(start, end));
  let progress = previous ? 0 : 1;
  const isMoving = () => progress < 1;

  return {
    tiles: moves.map(({ tile }) => tile),
    currentStates: states as readonly CardState[],
    isChanging: (index: number) => changes[index]!,
    isLeaving: (index: number) => moves[index]!.isLeaving,
    isEverPinned: (index: number) => moves[index]!.start.pinned > 0 || moves[index]!.end.pinned > 0,
    isMoving,
    currentStateAt: (cell: Point): CardState | undefined =>
      states[moves.findIndex(({ tile, isLeaving }) => !isLeaving && samePoint(cell, tile))],
    advance: (seconds: number, hopScale: number) => {
      progress = Math.min(1, progress + seconds / TRANSITION_SECONDS);
      const eased = ease(progress);
      const easedHeld = ease(Math.min(1, progress * HELD_SPEEDUP));
      moves.forEach(({ start, end, isHeld }, i) => {
        if (!changes[i]) return;
        const hop = hopHeight(start, end) * hopScale * (isHeld ? HELD_HOP_SCALE : 1);
        states[i] = interpolate(start, end, isHeld ? easedHeld : eased, hop);
      });
    },
    visibleCards: (): PlacedCard[] =>
      moves
        .map(({ tile }, i) => ({ tile, state: states[i]! }))
        .filter(({ state }) => state.scale > 0),
  };
}
