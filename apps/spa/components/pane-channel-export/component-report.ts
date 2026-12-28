import type { ComponentReportEntity, EntryEffectHistory } from '@boluo/api';
import { componentRefsMatch } from '@boluo/components/ref';
import type { IntlShape } from 'react-intl';
import { changeText, payloadText } from '../../counters/change-text';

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
