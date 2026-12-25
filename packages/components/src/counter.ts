import type {
  ComponentPayload,
  ComponentSnapshot,
  ComponentChangePreview,
} from '@boluo/types/bindings';

export const COUNTER_COMPONENT_TYPE = 'core/counter';
export const COUNTER_SCHEMA_VERSION = 1;

export interface CounterData {
  value: number;
  min: number | null;
  max: number | null;
}

/** In a preview, the value is null until its dice are rolled. */
export type CounterPreviewData = Omit<CounterData, 'value'> & { value: number | null };

export const readCounterPreviewPayload = (payload: ComponentPayload | null | undefined) => {
  if (payload?.payloadType !== 'JSON' || payload.schemaVersion !== 1) return null;
  const data = payload.data;
  if (
    data == null ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    (data.value !== null && typeof data.value !== 'number')
  )
    return null;
  if (data.min != null && typeof data.min !== 'number') return null;
  if (data.max != null && typeof data.max !== 'number') return null;
  return { value: data.value, min: data.min ?? null, max: data.max ?? null, data };
};

export const readCounterPayload = (payload: ComponentPayload | null | undefined) => {
  const counter = readCounterPreviewPayload(payload);
  if (counter == null || counter.value === null) return null;
  return { ...counter, value: counter.value };
};

export const formatCounterValue = (value: number | null): string =>
  value === null ? '??' : String(value);

export const readCounterReportItem = (item: ComponentSnapshot | ComponentChangePreview) => {
  if (item.component.componentType !== COUNTER_COMPONENT_TYPE) return null;
  const beforePayload = 'before' in item ? item.before : null;
  const afterPayload = 'payload' in item ? item.payload : item.after;
  const before = readCounterPayload(beforePayload);
  const after =
    'payload' in item ? readCounterPayload(item.payload) : readCounterPreviewPayload(item.after);
  if ((beforePayload !== null && !before) || (afterPayload !== null && !after)) return null;
  return { before, after };
};
