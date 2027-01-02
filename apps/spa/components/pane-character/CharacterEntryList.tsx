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
import { Spinner } from '@boluo/ui/Spinner';
import {
  CharacterStateGrid,
  CharacterStateGridCell,
  CounterStateRow,
  type CounterStateValueMeta,
} from '@boluo/ui/states/CounterStateRow';
import { type FC, useMemo } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { entryLabel, sortEntries } from '../../entries/metadata';
import { LogChannelSelect } from './LogChannelSelect';
import { COUNTER_LOG_DEBOUNCE_MS } from './state-mutations';

export interface CharacterEntryListProps {
  entries: EntryComponentMatch[] | undefined;
  isLoading: boolean;
  errorCode?: string;
  canEdit: boolean;
  channels: readonly Channel[];
  logChannelId: string | null;
  onChangeLogChannelId: (channelId: string | null) => void;
  onEdit?: (entryId: string | null) => void;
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
  const sortedEntries = useMemo(() => sortEntries(entries), [entries]);

  return (
    <section className="space-y-2 @lg:space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        <div className="flex items-center gap-1.5">
          <Variable className="text-text-secondary h-4 w-4 shrink-0" />
          <h3 className="text-text-primary text-sm font-semibold">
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
            <span className="text-text-muted text-xs tabular-nums">({sortedEntries.length})</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <LogChannelSelect
              channels={channels}
              channelId={logChannelId}
              onChange={onChangeLogChannelId}
            />
          )}
          {canEdit && onEdit != null && (
            <ButtonInline
              small
              onClick={() => onEdit(null)}
              disabled={isEnteringEditor}
              className="gap-1"
            >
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
        <div className="border-border-subtle text-text-muted rounded-sm border border-dashed py-4 text-center text-sm">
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
                onEdit={canEdit && onEdit != null ? () => onEdit(entry.id) : undefined}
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
