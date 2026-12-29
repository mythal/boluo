import type { ApplyEntryBatch, ComponentChangePreview, EntryBatchOperation } from '@boluo/api';
import type { BoundFormula, ParseResult, ParsedStateCommand } from '@boluo/interpreter';
import type { ScopeEntry } from '../entries/scope-entries';
import type { PresetCallIssue } from '../presets/types';
import type { StateRollPreparation } from '../script-rolls/state-changes';

export type CounterErrorReason =
  | 'UnknownCounter'
  | 'UnknownShownCounter'
  | 'UnsupportedComponent'
  | 'InvalidName'
  | 'InvalidNumber'
  | 'PendingRollReference'
  | 'PresetEntry';

export type CounterOperationError = { type: CounterErrorReason; counterName: string };

export interface CounterMutationPlan {
  /** Null while the new value waits for dice. */
  operation: EntryBatchOperation | null;
  change: ComponentChangePreview;
}

export type ShownFormulas = Array<BoundFormula | null>;

export type SpeakerCountersState =
  | { type: 'Loading' }
  | { type: 'Error' }
  | { type: 'Unavailable' }
  | {
      type: 'Ready';
      scopeId: string;
      entries: ScopeEntry[];
      /** Whether the user can change the states. Null while unknown. */
      canEdit: boolean | null;
      isRefreshing: boolean;
      lastRefreshFailed: boolean;
    };

export type ComposeCountersState = SpeakerCountersState | { type: 'Idle' };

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
  StateCommandPreparation | StateRollPreparation | { type: 'Pending'; parsed: ParseResult };

export interface PreparedCounterBatch {
  spaceId: string;
  scopeId: string;
  /**
   * Builds the operations for a sent message, rolling dice with its seed.
   * Pass fresh entries to rebuild them after a conflict.
   * Returns null if the command can no longer be applied, and nothing if there is no change.
   */
  resolve: (
    seed: number[],
    entries?: readonly ScopeEntry[],
  ) => Promise<ApplyEntryBatch['operations'] | null>;
}

export type PreparedCounterMessage =
  | { type: 'Ready'; parsed: ParseResult; batch: PreparedCounterBatch | null }
  | { type: 'Error'; error: StateCommandError | PresetCallIssue };

export type CommandIssue =
  | StateCommandError
  | PresetCallIssue
  | { type: 'LoadingCounters' }
  | { type: 'NewCounterNamedLikeDisplayName'; counterName: string };

export type CounterCommitResult = 'Applied' | 'Conflict' | 'WriteFailed';
