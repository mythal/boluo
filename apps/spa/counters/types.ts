import type {
  ApplyEntryBatch,
  ComponentChangePreview,
  EntryBatchOperation,
  EntryComponent,
  EntryMetadata,
} from '@boluo/api';
import type { BoundFormula, ParseResult, ParsedStateCommand } from '@boluo/interpreter';

export type CounterErrorReason =
  | 'UnknownCounter'
  | 'UnsupportedComponent'
  | 'InvalidName'
  | 'InvalidNumber'
  | 'PendingRollReference';

export type CounterOperationError = { type: CounterErrorReason; counterName: string };

export type EntryMaybeCounter = EntryMetadata & { counter?: EntryComponent };

export interface CounterMutationPlan {
  /** Null while the new value waits for dice. */
  operation: EntryBatchOperation | null;
  change: ComponentChangePreview;
}

export type ShownFormulas = Array<BoundFormula | null>;

export type ComposeCountersState =
  | { type: 'Idle' }
  | { type: 'Loading' }
  | { type: 'Error' }
  | { type: 'Unavailable' }
  | {
      type: 'Ready';
      scopeId: string;
      entries: EntryMaybeCounter[];
      isRefreshing: boolean;
      lastRefreshFailed: boolean;
    };

export type StateCommandError =
  | NonNullable<ParsedStateCommand['diagnostic']>
  | { type: 'EditingCommand' | 'MissingCharacter' | 'LoadFailed' }
  | CounterOperationError;

export type StateCommandPreparation = { parsed: ParseResult } & (
  | { type: 'NotApplicable' }
  | {
      type: 'Ready';
      plans: CounterMutationPlan[];
      /** By assignment; null where the message shows none. */ shownFormulas: ShownFormulas;
    }
  | { type: 'Error'; error: StateCommandError }
);

export type CounterPreviewPreparation =
  StateCommandPreparation | { type: 'Pending'; parsed: ParseResult };

export interface PreparedCounterBatch {
  spaceId: string;
  scopeId: string;
  /**
   * Builds the operations for a sent message, rolling dice with its seed.
   * Pass fresh entries to rebuild them after a conflict.
   * Returns null if the command can no longer be applied.
   */
  resolve: (
    seed: number[],
    entries?: readonly EntryMaybeCounter[],
  ) => ApplyEntryBatch['operations'] | null;
}

export type PreparedCounterMessage =
  | { type: 'Ready'; parsed: ParseResult; batch: PreparedCounterBatch | null }
  | { type: 'Error'; error: StateCommandError };

export type CounterIssue = StateCommandError | { type: 'LoadingCounters' };

export type CounterCommitResult = 'Applied' | 'Conflict' | 'WriteFailed';
