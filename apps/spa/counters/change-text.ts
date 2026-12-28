import type { ComponentChangePreview, ComponentPayload } from '@boluo/api';
import { COUNTER_COMPONENT_TYPE, readCounterPayload } from '@boluo/components/counter';
import type { IntlShape } from 'react-intl';

export const payloadText = (
  intl: IntlShape,
  componentType: string,
  payload: ComponentPayload | null,
) => {
  if (payload == null) return intl.formatMessage({ defaultMessage: 'Absent' });
  if (payload.payloadType === 'ASSET') return `asset:${payload.assetId}`;
  const data = readCounterPayload(payload);
  if (componentType === 'core/counter' && data) {
    return String(data.value);
  }
  return JSON.stringify(payload.data);
};

export const changeText = (
  intl: IntlShape,
  componentType: string,
  before: ComponentPayload | null,
  after: ComponentPayload | null,
): string => {
  const text = `${payloadText(intl, componentType, before)} → ${payloadText(intl, componentType, after)}`;
  if (componentType !== 'core/counter') return text;
  const beforeCounter = readCounterPayload(before);
  const afterCounter = readCounterPayload(after);
  if (beforeCounter == null || afterCounter == null) return text;
  const none = intl.formatMessage({ defaultMessage: 'No limit' });
  const limitChanges = [
    [intl.formatMessage({ defaultMessage: 'Min' }), beforeCounter.min, afterCounter.min] as const,
    [intl.formatMessage({ defaultMessage: 'Max' }), beforeCounter.max, afterCounter.max] as const,
  ]
    .filter(([, from, to]) => from !== to)
    .map(([label, from, to]) => `${label} ${from ?? none} → ${to ?? none}`);
  return limitChanges.length === 0 ? text : `${text} (${limitChanges.join(', ')})`;
};

export const counterChangesText = (
  intl: IntlShape,
  changes: readonly ComponentChangePreview[],
): string | null => {
  const areCounters = changes.every(
    ({ component }) => component.componentType === COUNTER_COMPONENT_TYPE,
  );
  if (changes.length === 0 || !areCounters) return null;
  return changes
    .map(
      ({ component, displayName, before, after }) =>
        `${displayName || component.key} ${changeText(intl, component.componentType, before, after)}`,
    )
    .join(', ');
};
