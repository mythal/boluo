export type CounterIntentOp = { mode: 'adjust'; delta: number } | { mode: 'set'; value: number };

export const applyCounterIntentOp = (currentValue: number, op: CounterIntentOp): number =>
  op.mode === 'adjust' ? currentValue + op.delta : op.value;

export const foldCounterIntentOp = (
  existing: CounterIntentOp | undefined,
  incoming: CounterIntentOp,
): CounterIntentOp => {
  if (incoming.mode === 'set') return incoming;
  if (existing == null) return incoming;
  if (existing.mode === 'set') {
    return { mode: 'set', value: existing.value + incoming.delta };
  }
  return { mode: 'adjust', delta: existing.delta + incoming.delta };
};
