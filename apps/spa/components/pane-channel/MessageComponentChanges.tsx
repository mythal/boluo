import type { ComponentReportEntity } from '@boluo/api';
import { useQueryEntries } from '@boluo/hooks/useQueryEntries';
import { useMemo } from 'react';
import { useMessageComponentHistory } from '../../entries/useMessageComponentHistory';
import { useChannel } from '../../hooks/useChannel';
import { ComponentReport } from './ComponentReport';
import { componentChangesFromHistory } from '../../entries/component-history';

// Each message row holds its own subscription; ENTRY_CHANGED already refreshes them,
// so opt out of the app-wide polling interval.
const DISPLAY_NAME_QUERY_CONFIG = { refreshInterval: 0 };

export const useResolvedMessageComponentChanges = (
  messageId: string,
  messageRevision?: number,
  entity?: ComponentReportEntity,
  hasEntryEffects = true,
) => {
  const channelSpaceId = useChannel()?.spaceId;
  // Without effects there is no history to fetch.
  const spaceId = hasEntryEffects ? channelSpaceId : undefined;
  const { data, error } = useMessageComponentHistory(spaceId, messageId, messageRevision);
  const scopeId =
    data?.[0]?.scopeId ??
    (entity?.report.type === 'Change' ? entity.report.items[0]?.scopeId : undefined);
  const { data: scopeEntries } = useQueryEntries(spaceId, scopeId, DISPLAY_NAME_QUERY_CONFIG);
  const displayNames = useMemo(
    () => new Map((scopeEntries ?? []).map((entry) => [entry.id, entry.displayName])),
    [scopeEntries],
  );
  const changes = useMemo(
    () => componentChangesFromHistory(data ?? [], displayNames),
    [data, displayNames],
  );
  let loadState: 'ready' | 'loading' | 'error' = 'ready';
  if (error) loadState = 'error';
  else if (hasEntryEffects && data == null) loadState = 'loading';
  return { changes, loadState };
};

export const MessageComponentChanges = ({
  messageId,
  messageRevision,
  entity,
  source,
}: {
  messageId: string;
  messageRevision?: number;
  entity?: ComponentReportEntity;
  source?: string;
}) => {
  const { changes, loadState } = useResolvedMessageComponentChanges(
    messageId,
    messageRevision,
    entity,
  );
  return (
    <ComponentReport
      source={source}
      entity={
        entity ?? {
          start: 0,
          len: 0,
          report: { type: 'Change', items: changes.map(({ component }) => component) },
        }
      }
      changes={changes}
      loadState={loadState}
    />
  );
};
