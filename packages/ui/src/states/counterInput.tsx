export type InlineCounterParseResult =
  { ok: true; nextValue: number; isDelta: boolean } | { ok: false };

/**
 * Parses inline counter input:
 * - `+N` / `-N` (including fullwidth `＋`, `－`, `−`) applies a relative delta without clamping.
 * - `N` sets an unsigned absolute integer.
 * - `=N` or `=-N` sets an explicit absolute integer (useful for negative values).
 */
export const parseInlineCounterInput = (
  raw: string,
  currentValue: number,
): InlineCounterParseResult => {
  const normalized = raw
    .trim()
    .replaceAll('＋', '+')
    .replaceAll('－', '-')
    .replaceAll('−', '-')
    .replaceAll('＝', '=');

  if (normalized === '') return { ok: false };
  if (/^[+-]\d+$/.test(normalized)) {
    const delta = Number.parseInt(normalized, 10);
    const nextValue = currentValue + delta;
    return Number.isSafeInteger(nextValue) ? { ok: true, nextValue, isDelta: true } : { ok: false };
  }
  if (/^=-?\d+$/.test(normalized)) {
    const nextValue = Number.parseInt(normalized.slice(1), 10);
    return Number.isSafeInteger(nextValue)
      ? { ok: true, nextValue, isDelta: false }
      : { ok: false };
  }
  if (/^\d+$/.test(normalized)) {
    const nextValue = Number.parseInt(normalized, 10);
    return Number.isSafeInteger(nextValue)
      ? { ok: true, nextValue, isDelta: false }
      : { ok: false };
  }
  return { ok: false };
};

/**
 * Steps a counter value while clamping within `[min, max]`, and allows stepping smoothly back
 * toward bounds when the current value was temporarily pushed past `max` or below `min`.
 */
export const clampCounterStep = (
  currentValue: number,
  delta: number,
  min?: number | null,
  max?: number | null,
): number => {
  const rawNext = currentValue + delta;
  if (delta < 0 && max != null && currentValue > max) {
    return Math.max(min ?? Number.NEGATIVE_INFINITY, rawNext);
  }
  if (delta > 0 && min != null && currentValue < min) {
    return Math.min(max ?? Number.POSITIVE_INFINITY, rawNext);
  }
  const lower = min ?? Number.NEGATIVE_INFINITY;
  const upper = max ?? Number.POSITIVE_INFINITY;
  return Math.max(lower, Math.min(upper, rawNext));
};
