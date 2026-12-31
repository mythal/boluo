export const PASSIVE_QUERY_CONFIG = {
  revalidateIfStale: false,
  revalidateOnFocus: false,
} as const;

export const IMMUTABLE_QUERY_CONFIG = {
  ...PASSIVE_QUERY_CONFIG,
  refreshInterval: 0,
} as const;

/** For what is refreshed by events, including after a reconnection. */
export const EVENT_DRIVEN_QUERY_CONFIG = {
  refreshInterval: 0,
} as const;

/** For what is never written again, unlike what only changes together with an event. */
export const PERMANENT_QUERY_CONFIG = {
  ...IMMUTABLE_QUERY_CONFIG,
  revalidateOnReconnect: false,
} as const;

export const CACHE_ONLY_QUERY_CONFIG = {
  ...PASSIVE_QUERY_CONFIG,
  revalidateOnMount: false,
} as const;
