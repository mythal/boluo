import type { EntryComponentMatch } from '@boluo/api';
import { readCounterPayload } from '@boluo/components/counter';

export interface StateDraftValues {
  key: string;
  displayName: string;
  aliases: string[];
  value: number;
  min: number | null;
  max: number | null;
}

export interface StateBaseline {
  values: StateDraftValues;
  metadataVersion: string;
  componentVersion: string;
}

export type SelectionTarget =
  | { type: 'AUTO_FIRST' }
  | { type: 'EXISTING'; entryId: string }
  | { type: 'NEW' }
  | { type: 'NONE' };

export interface EditorDraftState {
  entryId: string | null;
  draft: StateDraftValues;
  valueInput: string;
  maxInput: string;
  minInput: string;
  aliasDraft: string;
  baseline: StateBaseline | null;
}

export const parseOptionalInt = (raw: string): number | null | 'INVALID' => {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  if (!/^-?\d+$/.test(trimmed)) return 'INVALID';
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) ? parsed : 'INVALID';
};

export const draftFromEntry = (entry: EntryComponentMatch): StateDraftValues => {
  const counter = readCounterPayload(entry.component);
  return {
    key: entry.key,
    displayName: entry.displayName,
    aliases: [...entry.aliases],
    value: counter?.value ?? 0,
    min: counter?.min ?? null,
    max: counter?.max ?? null,
  };
};

export const baselineFromEntry = (entry: EntryComponentMatch): StateBaseline => ({
  values: draftFromEntry(entry),
  metadataVersion: entry.metadataVersion,
  componentVersion: entry.component?.version ?? '',
});

export const sessionFromBaseline = (
  entryId: string,
  baseline: StateBaseline,
): EditorDraftState => ({
  entryId,
  draft: baseline.values,
  valueInput: String(baseline.values.value),
  maxInput: baseline.values.max == null ? '' : String(baseline.values.max),
  minInput: baseline.values.min == null ? '' : String(baseline.values.min),
  aliasDraft: '',
  baseline,
});

export const blankSession = (key = ''): EditorDraftState => ({
  entryId: null,
  draft: { key, displayName: '', aliases: [], value: 0, min: null, max: null },
  valueInput: '0',
  maxInput: '',
  minInput: '',
  aliasDraft: '',
  baseline: null,
});

const isDraftDirty = (draft: StateDraftValues, baseline: StateDraftValues | null): boolean => {
  if (baseline == null) return true;
  return (
    draft.key !== baseline.key ||
    draft.displayName !== baseline.displayName ||
    draft.value !== baseline.value ||
    draft.min !== baseline.min ||
    draft.max !== baseline.max ||
    draft.aliases.length !== baseline.aliases.length ||
    draft.aliases.some((alias, index) => alias !== baseline.aliases[index])
  );
};

export const evaluateSession = ({
  draft,
  valueInput,
  maxInput,
  minInput,
  aliasDraft,
  baseline,
}: EditorDraftState) => {
  const parsedValue = parseOptionalInt(valueInput);
  const parsedMax = parseOptionalInt(maxInput);
  const parsedMin = parseOptionalInt(minInput);
  const hasChanges =
    aliasDraft.trim() !== '' ||
    typeof parsedValue !== 'number' ||
    parsedMax === 'INVALID' ||
    parsedMin === 'INVALID' ||
    isDraftDirty(
      { ...draft, value: parsedValue, max: parsedMax, min: parsedMin },
      baseline?.values ?? null,
    );
  return { parsedValue, parsedMax, parsedMin, hasChanges };
};

export const resolveEditorTarget = ({
  editSession,
  selection,
  entries,
  sortedEntries,
}: {
  editSession: EditorDraftState | null;
  selection: SelectionTarget;
  entries: readonly EntryComponentMatch[] | undefined;
  sortedEntries: readonly EntryComponentMatch[];
}): {
  selectedEntry: EntryComponentMatch | null;
  isRemotelyDeleted: boolean;
  effectiveSelection: SelectionTarget | null;
} => {
  if (editSession != null) {
    if (editSession.entryId == null) {
      return {
        selectedEntry: null,
        isRemotelyDeleted: false,
        effectiveSelection: { type: 'NEW' },
      };
    }
    const selectedEntry = sortedEntries.find((entry) => entry.id === editSession.entryId) ?? null;
    return {
      selectedEntry,
      isRemotelyDeleted: entries != null && selectedEntry == null,
      effectiveSelection: { type: 'EXISTING', entryId: editSession.entryId },
    };
  }

  let selectedEntry: EntryComponentMatch | null;
  if (selection.type === 'EXISTING') {
    selectedEntry =
      sortedEntries.find((entry) => entry.id === selection.entryId) ?? sortedEntries[0] ?? null;
  } else if (selection.type === 'AUTO_FIRST') {
    selectedEntry = sortedEntries[0] ?? null;
  } else {
    selectedEntry = null;
  }

  const effectiveSelection: SelectionTarget | null =
    selection.type === 'NEW'
      ? selection
      : selectedEntry != null
        ? { type: 'EXISTING', entryId: selectedEntry.id }
        : null;

  return {
    selectedEntry,
    isRemotelyDeleted: false,
    effectiveSelection,
  };
};

export const applyEditorSessionUpdate = ({
  prev,
  selectedEntry,
  entries,
  sortedEntries,
  updater,
}: {
  prev: EditorDraftState | null;
  selectedEntry: EntryComponentMatch | null;
  entries: readonly EntryComponentMatch[] | undefined;
  sortedEntries: readonly EntryComponentMatch[];
  updater: (current: EditorDraftState) => EditorDraftState;
}): EditorDraftState | null => {
  const seed =
    prev ??
    (selectedEntry != null
      ? sessionFromBaseline(selectedEntry.id, baselineFromEntry(selectedEntry))
      : blankSession());
  const next = updater(seed);
  if (next.entryId != null && next.baseline != null) {
    const entryStillExists =
      entries == null || sortedEntries.some((entry) => entry.id === next.entryId);
    if (entryStillExists && !evaluateSession(next).hasChanges) {
      return null;
    }
  }
  return next;
};
