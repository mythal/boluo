import type { Channel, EntryComponentMatch } from '@boluo/api';
import { readCounterPayload } from '@boluo/components/counter';
import Check from '@boluo/icons/Check';
import Edit from '@boluo/icons/Edit';
import Variable from '@boluo/icons/Variable';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { CircleIndicator } from '@boluo/ui/CircleIndicator';
import { ErrorMessageBox } from '@boluo/ui/ErrorMessageBox';
import { Failed } from '@boluo/ui/Failed';
import { Loading } from '@boluo/ui/Loading';
import { Select } from '@boluo/ui/Select';
import { Spinner } from '@boluo/ui/Spinner';
import {
  CharacterStateGrid,
  CharacterStateGridCell,
  CounterStateRow,
  type CounterStateValueMeta,
} from '@boluo/ui/states/CounterStateRow';
import { type FC, useMemo } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { entryLabel } from '../../entries/metadata';
import { COUNTER_LOG_DEBOUNCE_MS, sortCounterEntries } from './state-mutations';

export interface CharacterEntryListProps {
  entries: EntryComponentMatch[] | undefined;
  isLoading: boolean;
  errorCode?: string;
  canEdit: boolean;
  channels: readonly Channel[];
  logChannelId: string | null;
  onChangeLogChannelId: (channelId: string | null) => void;
  onEdit?: () => void;
  isEnteringEditor?: boolean;
  adjustValue: (entryId: string, nextValue: number, meta?: CounterStateValueMeta) => void;
  pendingEntryIds: ReadonlySet<string>;
  pendingBatchExpiresAt: number | null;
  justSaved: boolean;
  adjustError: string | null;
}

export const CharacterEntryList: FC<CharacterEntryListProps> = ({
  entries,
  isLoading,
  errorCode,
  canEdit,
  channels,
  logChannelId,
  onChangeLogChannelId,
  onEdit,
  isEnteringEditor = false,
  adjustValue,
  pendingEntryIds,
  pendingBatchExpiresAt,
  justSaved,
  adjustError,
}) => {
  const intl = useIntl();
  const sortedEntries = useMemo(() => sortCounterEntries(entries), [entries]);
  const logToLabel = intl.formatMessage({ defaultMessage: 'Log to' });

  return (
    <section className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1">
          <Variable className="text-text-secondary h-3.5 w-3.5" />
          <h3 className="text-text-primary text-xs font-bold">
            <FormattedMessage defaultMessage="States" />
          </h3>
          {pendingBatchExpiresAt != null ? (
            <CircleIndicator
              countdown={{ durationMs: COUNTER_LOG_DEBOUNCE_MS, expiresAt: pendingBatchExpiresAt }}
              className="text-brand-strong h-3.5 w-3.5 shrink-0"
            />
          ) : pendingEntryIds.size > 0 ? (
            <Spinner className="h-3.5 w-3.5 shrink-0" />
          ) : justSaved ? (
            <Check
              aria-label={intl.formatMessage({ defaultMessage: 'Saved' })}
              className="text-state-success-text h-3.5 w-3.5 shrink-0"
            />
          ) : (
            <span className="text-text-muted text-[11px] tabular-nums">
              ({sortedEntries.length})
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {canEdit && (
            <label className="flex items-center gap-1 text-xs">
              <span className="text-text-muted shrink-0 text-[11px]">{logToLabel}</span>
              <div className="w-36">
                <Select
                  small
                  aria-label={logToLabel}
                  value={logChannelId ?? ''}
                  onChange={(event) => onChangeLogChannelId(event.target.value || null)}
                >
                  <option value="">{intl.formatMessage({ defaultMessage: "Don't log" })}</option>
                  {channels.map((channel) => (
                    <option key={channel.id} value={channel.id}>
                      #{channel.name}
                    </option>
                  ))}
                </Select>
              </div>
            </label>
          )}
          {canEdit && onEdit != null && (
            <ButtonInline small onClick={onEdit} disabled={isEnteringEditor} className="gap-1">
              <Edit className="h-3 w-3" />
              <span>
                <FormattedMessage defaultMessage="Edit states" />
              </span>
            </ButtonInline>
          )}
        </div>
      </div>

      {adjustError != null && (
        <ErrorMessageBox>
          <span className="text-state-danger-text text-xs">{adjustError}</span>
        </ErrorMessageBox>
      )}

      {errorCode && (
        <Failed
          code={errorCode}
          title={<FormattedMessage defaultMessage="Failed to query character states" />}
        />
      )}
      {isLoading && <Loading />}
      {!isLoading && errorCode == null && sortedEntries.length === 0 && (
        <div className="border-border-subtle text-text-muted rounded-sm border border-dashed py-3 text-center text-xs">
          <FormattedMessage defaultMessage="No states have been added yet." />
        </div>
      )}
      {!isLoading && errorCode == null && sortedEntries.length > 0 && (
        <CharacterStateGrid>
          {sortedEntries.map((entry) => {
            const counter = readCounterPayload(entry.component);
            if (counter == null) {
              return (
                <CharacterStateGridCell key={entry.id}>
                  <span className="truncate font-medium">{entryLabel(entry)}</span>
                  <span className="text-text-muted shrink-0">
                    <FormattedMessage
                      defaultMessage="Unsupported component: {types}"
                      values={{ types: entry.componentType }}
                    />
                  </span>
                </CharacterStateGridCell>
              );
            }
            return (
              <CounterStateRow
                key={entry.id}
                entryKey={entry.key}
                displayName={entry.displayName}
                aliases={entry.aliases}
                value={counter.value}
                min={counter.min}
                max={counter.max}
                dirty={pendingEntryIds.has(entry.id)}
                readOnly={!canEdit}
                disabled={isEnteringEditor}
                onChangeValue={
                  canEdit ? (nextValue, meta) => adjustValue(entry.id, nextValue, meta) : undefined
                }
              />
            );
          })}
        </CharacterStateGrid>
      )}
    </section>
  );
};
