export const PASSIVE_QUERY_CONFIG = {
  revalidateIfStale: false,
  revalidateOnFocus: false,
} as const;

export const IMMUTABLE_QUERY_CONFIG = {
  ...PASSIVE_QUERY_CONFIG,
  refreshInterval: 0,
} as const;

export const CACHE_ONLY_QUERY_CONFIG = {
  ...PASSIVE_QUERY_CONFIG,
  revalidateOnMount: false,
} as const;
