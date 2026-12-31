import type { ChatEffect } from './chat.types';

/** Requests have no time limit of their own, and a lost one must not hold up the effect that replaces it. */
export const EFFECT_TIMEOUT_MS = 30_000;

interface Options {
  readonly readQueue: () => readonly ChatEffect[];
  readonly subscribeQueue: (listener: () => void) => () => void;
  readonly apply: (effect: ChatEffect) => Promise<void>;
  /** Has to take the effect out of the queue. */
  readonly onHandled: (effectId: string) => void;
  readonly onError: (error: unknown, effect: ChatEffect) => void;
  /** Workers of the same queue share it, or a restart would apply effects in progress again. */
  readonly busyLanes: Set<string>;
}

/** Settles when the effect was applied, or gives up waiting for it. */
const settle = async (applied: Promise<void>): Promise<void> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<void>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Timed out')), EFFECT_TIMEOUT_MS);
  });
  try {
    await Promise.race([applied, timedOut]);
  } finally {
    clearTimeout(timer);
  }
};

/** The queue holds at most one effect with the same key. Those without one are independent. */
const laneOf = (effect: ChatEffect): string =>
  'dedupeKey' in effect ? effect.dedupeKey : effect.id;

/**
 * Applies each effect in the queue once. An effect that replaces one being applied waits for it, and
 * all others start at once, so that a slow request holds up nothing else. Returns how to stop.
 */
export const startChatEffectWorker = ({
  readQueue,
  subscribeQueue,
  apply,
  onHandled,
  onError,
  busyLanes,
}: Options): (() => void) => {
  let isStopped = false;

  const run = async (effect: ChatEffect, lane: string) => {
    try {
      await settle(apply(effect));
    } catch (error) {
      onError(error, effect);
    }
    onHandled(effect.id);
    busyLanes.delete(lane);
    startWaiting();
  };

  const startWaiting = () => {
    if (isStopped) return;
    for (const effect of readQueue()) {
      const lane = laneOf(effect);
      if (busyLanes.has(lane)) continue;
      busyLanes.add(lane);
      void run(effect, lane);
    }
  };

  // React may stop the worker right after starting it, and then start another one.
  const startSoon = () => queueMicrotask(startWaiting);
  const unsubscribe = subscribeQueue(startSoon);
  startSoon();
  return () => {
    isStopped = true;
    unsubscribe();
  };
};
