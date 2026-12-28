const SERVER_HEARTBEAT_MS = 8_000;

export const LIVENESS_CHECK_INTERVAL_MS = 3_000;
export const SILENCE_LIMIT_MS = 3 * SERVER_HEARTBEAT_MS + 6_000;
export const DOUBT_LIMIT_MS = SERVER_HEARTBEAT_MS + 4_000;

export interface Liveness {
  deadline: number;
  checkedAt: number;
  isDeadlineExtended: boolean;
}

export const messageReceived = (now: number): Liveness => ({
  deadline: now + SILENCE_LIMIT_MS,
  checkedAt: now,
  isDeadlineExtended: false,
});

/** The browser may be wrong about the network, so a heartbeat still decides. */
export const networkChanged = (liveness: Liveness, now: number): Liveness => ({
  ...liveness,
  deadline: Math.min(liveness.deadline, now + DOUBT_LIMIT_MS),
});

export const checkLiveness = (liveness: Liveness, now: number): Liveness | 'lost' => {
  if (now <= liveness.deadline) return { ...liveness, checkedAt: now };
  const mayHaveUnhandledMessages = now - liveness.checkedAt > 2 * LIVENESS_CHECK_INTERVAL_MS;
  if (!mayHaveUnhandledMessages || liveness.isDeadlineExtended) return 'lost';
  return { deadline: now + DOUBT_LIMIT_MS, checkedAt: now, isDeadlineExtended: true };
};
