export type CounterIntentOp =
  { mode: 'adjust'; delta: number } | { mode: 'set'; value: number; max?: number };

export const applyCounterIntentOp = (currentValue: number, op: CounterIntentOp): number =>
  op.mode === 'adjust' ? currentValue + op.delta : op.value;

export const foldCounterIntentOp = (
  existing: CounterIntentOp | undefined,
  incoming: CounterIntentOp,
): CounterIntentOp => {
  if (existing == null) return incoming;
  if (incoming.mode === 'set') {
    // A later set without its own max keeps the earlier one.
    return existing.mode === 'set' && incoming.max === undefined
      ? { ...existing, value: incoming.value }
      : incoming;
  }
  if (existing.mode === 'set') {
    return { ...existing, value: existing.value + incoming.delta };
  }
  return { mode: 'adjust', delta: existing.delta + incoming.delta };
};
