export const CHANNEL_PING_KEY = 'channel/ping';

/** Initial strong attention phase (pulsing ring + wash). */
export const CHANNEL_PING_STRONG_MS = 3_000;

/** Quiet linger phase after the initial pulse. */
const CHANNEL_PING_LINGER_MS = 42_000;

/** Total lifetime of a single channel ping before automatic expiry. */
export const CHANNEL_PING_TOTAL_MS = CHANNEL_PING_STRONG_MS + CHANNEL_PING_LINGER_MS;

/** Minimum interval between sending new pings (cancelling an active ping is never throttled). */
export const CHANNEL_PING_COOLDOWN_MS = 1_500;
