import type { ComponentPayload, ComponentReportEntity, EntryEffectHistory } from '@boluo/api';
import { componentRefsMatch } from '@boluo/components/ref';
import { readCounterPayload } from '@boluo/components/counter';
import type { IntlShape } from 'react-intl';

const payloadText = (intl: IntlShape, componentType: string, payload: ComponentPayload | null) => {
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

export const exportComponentReportText = (
  intl: IntlShape,
  entity: ComponentReportEntity,
  effects: readonly EntryEffectHistory[],
): string => {
  const { report } = entity;
  if (report.items.length === 0) {
    return intl.formatMessage({ defaultMessage: 'No components.' });
  }
  if (report.type === 'Change') {
    const history = effects.flatMap((effect) => effect.componentHistory);
    return report.items
      .flatMap((component) => {
        const changes = history.filter((change) => componentRefsMatch(component, change));
        if (!changes.length) {
          return `${component.key}: ${intl.formatMessage({ defaultMessage: 'Change not confirmed' })}`;
        }
        return changes.map((change) => {
          const after = change.action === 'REMOVE' ? null : change.payload;
          return `${change.key}: ${changeText(intl, change.componentType, change.beforePayload, after)}`;
        });
      })
      .join('\n');
  }
  return report.items
    .map((item) => {
      const name = item.displayName || item.component.key;
      const label = name === item.component.key ? name : `${name} (${item.component.key})`;
      if ('payload' in item) {
        return `${label}: ${payloadText(intl, item.component.componentType, item.payload)}`;
      }
      const change = changeText(intl, item.component.componentType, item.before, item.after);
      return `${intl.formatMessage({ defaultMessage: 'Preview' })}: ${label}: ${change}`;
    })
    .join('\n');
};
