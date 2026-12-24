import type { ComponentChangePreview, ComponentReportEntity } from '@boluo/api';
import { readCounterReportItem } from '@boluo/components/counter';
import { CounterArrowValue, EntryName } from '@boluo/ui/entities/EntityComponentReport';
import { Spinner } from '@boluo/ui/Spinner';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { ComponentReport } from './ComponentReport';
import { useResolvedMessageComponentChanges } from './MessageComponentChanges';

const SYSTEM_INLINE_THRESHOLD = 4;

interface Props {
  messageId: string;
  messageRevision?: number;
  hasEntryEffects: boolean;
  entity: ComponentReportEntity;
  source?: string;
}

const isSimpleCounterChange = (item: ComponentChangePreview): boolean => {
  const parsed = readCounterReportItem(item);
  return parsed != null && parsed.after != null;
};

const ResolvedChangeBody: FC<{
  items: ComponentChangePreview[];
  loadState: 'ready' | 'loading' | 'error';
  entity: ComponentReportEntity;
  source?: string;
}> = ({ items, loadState, entity, source }) => {
  if (loadState === 'loading') {
    return (
      <span className="text-text-muted inline-flex items-center gap-1">
        <Spinner />
        <FormattedMessage defaultMessage="Loading…" />
      </span>
    );
  }
  if (
    loadState === 'ready' &&
    items.length > 0 &&
    items.length <= SYSTEM_INLINE_THRESHOLD &&
    items.every(isSimpleCounterChange)
  ) {
    const keyCounts = new Map<string, number>();
    return (
      <>
        {items.map((item, index) => {
          const parsed = readCounterReportItem(item);
          if (parsed == null || parsed.after == null) return null;
          const baseKey = `${item.component.scopeId}:${item.component.entryId ?? item.component.key}:${parsed.before?.value ?? 'none'}:${parsed.after.value}`;
          const seen = keyCounts.get(baseKey) ?? 0;
          keyCounts.set(baseKey, seen + 1);
          const itemKey = `${baseKey}:${seen}`;
          return (
            <span key={itemKey} className="inline-flex items-baseline gap-1.5">
              {index > 0 && (
                <span className="text-text-muted" aria-hidden="true">
                  ·
                </span>
              )}
              <span className="text-text-secondary font-medium">
                <EntryName
                  entryKey={item.component.key}
                  displayName={item.displayName}
                  compact
                  showKey={false}
                />
              </span>
              <CounterArrowValue
                before={parsed.before}
                after={parsed.after}
                undecided={item.undecided}
              />
            </span>
          );
        })}
      </>
    );
  }

  return (
    <div className="w-full">
      <ComponentReport source={source} entity={entity} changes={items} loadState={loadState} />
    </div>
  );
};

const CommittedSystemChangeBody: FC<Props> = ({
  messageId,
  messageRevision,
  hasEntryEffects,
  entity,
  source,
}) => {
  const committed = useResolvedMessageComponentChanges(
    messageId,
    messageRevision,
    entity,
    hasEntryEffects,
  );
  return (
    <ResolvedChangeBody
      items={committed.changes}
      loadState={committed.loadState}
      entity={entity}
      source={source}
    />
  );
};

export const SystemChangeMessageBody: FC<Props> = (props) => {
  if (props.entity.report.type === 'ChangePreview') {
    return (
      <ResolvedChangeBody
        items={props.entity.report.items}
        loadState="ready"
        entity={props.entity}
        source={props.source}
      />
    );
  }
  return <CommittedSystemChangeBody {...props} />;
};
