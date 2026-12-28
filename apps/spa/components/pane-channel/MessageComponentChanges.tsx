import type { ComponentReportEntity } from '@boluo/api';
import { useQueryEntries } from '@boluo/hooks/useQueryEntries';
import type { ReportLoadState } from '@boluo/ui/entities/EntityComponentReport';
import { useMemo } from 'react';
import { useMessageComponentHistory } from '../../entries/useMessageComponentHistory';
import { useChannel } from '../../hooks/useChannel';
import { ComponentReport } from './ComponentReport';
import { componentChangesFromHistory } from '../../entries/component-history';

// Each message row holds its own subscription; ENTRY_CHANGED already refreshes them,
// so opt out of the app-wide polling interval.
const DISPLAY_NAME_QUERY_CONFIG = { refreshInterval: 0 };

// A sent change stays the same, and `useSend` refreshes the user's own ones.
export const SENT_CHANGE_QUERY_CONFIG = { refreshInterval: 0, revalidateOnFocus: false };

interface MessageComponentChangesOptions {
  messageRevision?: number;
  entity?: ComponentReportEntity;
  hasEntryEffects?: boolean;
  historyConfig?: Parameters<typeof useMessageComponentHistory>[3];
}

export const useMessageComponentChanges = (
  channelSpaceId: string | undefined,
  messageId: string,
  {
    messageRevision,
    entity,
    hasEntryEffects = true,
    historyConfig,
  }: MessageComponentChangesOptions = {},
) => {
  // Without effects there is no history to fetch.
  const spaceId = hasEntryEffects ? channelSpaceId : undefined;
  const { data, error } = useMessageComponentHistory(
    spaceId,
    messageId,
    messageRevision,
    historyConfig,
  );
  const scopeId =
    data?.[0]?.scopeId ??
    (entity?.report.type === 'Change' ? entity.report.items[0]?.scopeId : undefined);
  const { data: scopeEntries, error: scopeError } = useQueryEntries(
    spaceId,
    scopeId,
    DISPLAY_NAME_QUERY_CONFIG,
  );
  const displayNames = useMemo(
    () => new Map((scopeEntries ?? []).map((entry) => [entry.id, entry.displayName])),
    [scopeEntries],
  );
  const changes = useMemo(
    () => componentChangesFromHistory(data ?? [], displayNames),
    [data, displayNames],
  );
  let loadState: ReportLoadState = 'ready';
  if (error) loadState = 'error';
  else if (hasEntryEffects && data == null) loadState = 'loading';
  else if (data?.length === 0 && scopeId != null && scopeEntries == null) {
    // The server leaves out changes in scopes the reader may not view.
    if (scopeError == null) loadState = 'loading';
    else if (scopeError.code === 'NO_PERMISSION') loadState = 'no-permission';
  }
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
  const { changes, loadState } = useMessageComponentChanges(useChannel()?.spaceId, messageId, {
    messageRevision,
    entity,
  });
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
