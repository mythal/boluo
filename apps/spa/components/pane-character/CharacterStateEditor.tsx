import type { Channel, Character, EntryComponentMatch } from '@boluo/api';
import { readCounterPayload } from '@boluo/components/counter';
import { useQueryEntries } from '@boluo/hooks/useQueryEntries';
import Check from '@boluo/icons/Check';
import GripVertical from '@boluo/icons/GripVertical';
import List from '@boluo/icons/List';
import Plus from '@boluo/icons/Plus';
import Save from '@boluo/icons/Save';
import Trash from '@boluo/icons/Trash';
import Undo2 from '@boluo/icons/Undo2';
import X from '@boluo/icons/X';
import { Badge } from '@boluo/ui/Badge';
import { Button } from '@boluo/ui/Button';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { ErrorMessageBox } from '@boluo/ui/ErrorMessageBox';
import { formatCounterSide } from '@boluo/ui/entities/EntityComponentReport';
import { Select } from '@boluo/ui/Select';
import { TextInput } from '@boluo/ui/TextInput';
import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { normalizeVariableLookupKey } from '@boluo/interpreter';
import clsx from 'clsx';
import {
  type FC,
  type ReactNode,
  useCallback,
  useImperativeHandle,
  useMemo,
  useState,
  type Ref,
} from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import {
  entryLabel,
  isValidEntryDisplayName,
  isValidEntryKey,
  normalizeEntryDisplayName,
} from '../../entries/metadata';
import {
  applyEditorSessionUpdate,
  baselineFromEntry,
  blankSession,
  type EditorDraftState,
  evaluateSession,
  resolveEditorTarget,
  type SelectionTarget,
  sessionFromBaseline,
  type StateBaseline,
  type StateDraftValues,
} from './character-state-editor-session';
import { StateCommandExamples } from './StateCommandExamples';
import { LogChannelSelect } from './LogChannelSelect';
import {
  collectOtherScopeIdentifiers,
  MAX_ENTRY_ALIASES,
  sortCounterEntries,
} from './state-mutations';
import { useCharacterStateEditorMutation } from './useCharacterStateEditorMutation';

export interface CharacterStateEditorHandle {
  requestExit: () => void;
}

interface CharacterStateEditorProps {
  spaceId: string;
  character: Character;
  entries: EntryComponentMatch[] | undefined;
  initialEntryId: string | null;
  channels: readonly Channel[];
  logChannelId: string | null;
  onChangeLogChannelId: (channelId: string | null) => void;
  onExit: () => void;
  ref?: Ref<CharacterStateEditorHandle>;
}

type PendingNavigation =
  | { type: 'SELECT'; entryId: string }
  | { type: 'CREATE'; key: string }
  | { type: 'OPEN_MANAGE_LIST' }
  | { type: 'ENTER_BULK_DELETE' }
  | { type: 'EXIT' };

interface BulkDeleteState {
  selectedIds: ReadonlySet<string>;
  /** Start of the next Shift range. */
  anchorId: string | null;
  confirming: boolean;
}

const EMPTY_BULK_DELETE: BulkDeleteState = {
  selectedIds: new Set(),
  anchorId: null,
  confirming: false,
};

const StateRowSummary: FC<{
  entry: EntryComponentMatch;
  isSelected?: boolean;
  isDirty?: boolean;
}> = ({ entry, isSelected = false, isDirty = false }) => {
  const intl = useIntl();
  const counter = readCounterPayload(entry.component);
  const label = entryLabel(entry);
  return (
    <>
      <span className="min-w-0 shrink truncate text-sm font-medium">{label}</span>
      {isDirty && (
        <span
          aria-label={intl.formatMessage({ defaultMessage: 'Unsaved changes' })}
          className="bg-state-warning-border h-1.5 w-1.5 shrink-0 rounded-full"
        />
      )}
      {label !== entry.key && (
        <span
          className={clsx(
            'min-w-0 shrink-[999] truncate font-mono text-xs',
            isSelected ? 'text-text-secondary' : 'text-text-muted',
          )}
        >
          {entry.key}
        </span>
      )}
      {counter != null && (
        <span
          className={clsx(
            'ml-auto shrink-0 font-mono text-xs tabular-nums',
            isSelected ? 'text-text-primary font-semibold' : 'text-text-secondary',
          )}
        >
          {formatCounterSide(counter.value, counter.max)}
        </span>
      )}
    </>
  );
};

interface SortableMasterRowProps {
  entry: EntryComponentMatch;
  isSelected: boolean;
  isDirty?: boolean;
  disabled: boolean;
  onSelect: () => void;
}

const SortableMasterRow: FC<SortableMasterRowProps> = ({
  entry,
  isSelected,
  isDirty = false,
  disabled,
  onSelect,
}) => {
  const intl = useIntl();
  const {
    attributes,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: entry.id,
    disabled,
  });
  const dragLabel = intl.formatMessage({ defaultMessage: 'Drag to reorder' });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={clsx(
        'flex w-full items-center rounded-sm border transition-colors',
        isSelected
          ? 'border-border-strong bg-surface-selectable-selected'
          : 'border-border-default bg-surface-default hover:bg-surface-selectable-hover',
        isDragging && 'z-10 opacity-90 shadow-md',
      )}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        disabled={disabled}
        title={dragLabel}
        aria-label={dragLabel}
        {...attributes}
        {...listeners}
        className={clsx(
          'focus-visible:ring-border-focus flex shrink-0 touch-none items-center justify-center self-stretch rounded-xs px-1.5 py-1.5 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset',
          disabled ? 'cursor-not-allowed opacity-40' : 'cursor-grab active:cursor-grabbing',
          isSelected ? 'text-text-secondary' : 'text-text-muted',
        )}
      >
        <GripVertical className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={isSelected}
        className="focus-visible:ring-border-focus flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-xs py-1.5 pr-2 text-left focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
      >
        <StateRowSummary entry={entry} isSelected={isSelected} isDirty={isDirty} />
      </button>
    </div>
  );
};

interface BulkSelectableRowProps {
  entry: EntryComponentMatch;
  isChecked: boolean;
  disabled: boolean;
  onToggle: (shiftKey: boolean) => void;
}

const BulkSelectableRow: FC<BulkSelectableRowProps> = ({
  entry,
  isChecked,
  disabled,
  onToggle,
}) => {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={isChecked}
      disabled={disabled}
      onClick={(event) => onToggle(event.shiftKey)}
      className={clsx(
        'focus-visible:ring-border-focus flex w-full cursor-pointer items-center gap-2 rounded-sm border px-2 py-1.5 text-left transition-colors select-none focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset disabled:cursor-not-allowed disabled:opacity-50',
        isChecked
          ? 'border-state-danger-border bg-state-danger-bg/50'
          : 'border-border-default bg-surface-default hover:bg-surface-selectable-hover',
      )}
    >
      <span
        aria-hidden="true"
        className={clsx(
          'flex h-4 w-4 shrink-0 items-center justify-center rounded-xs border transition-colors',
          isChecked
            ? 'border-action-danger-border bg-action-danger-bg text-action-primary-text'
            : 'border-border-strong bg-surface-unit',
        )}
      >
        {isChecked && <Check className="h-3 w-3" />}
      </span>
      <StateRowSummary entry={entry} />
    </button>
  );
};

const CounterNumberField: FC<{
  id: string;
  label: ReactNode;
  value: string;
  invalid: boolean;
  placeholder?: string;
  disabled: boolean;
  onChange: (value: string) => void;
}> = ({ id, label, value, invalid, placeholder, disabled, onChange }) => (
  <div className="min-w-0 space-y-1.5">
    <label htmlFor={id} className="text-text-secondary block text-sm font-medium">
      {label}
    </label>
    <TextInput
      small
      id={id}
      type="text"
      inputMode="numeric"
      className="w-full font-mono tabular-nums"
      disabled={disabled}
      variant={invalid ? 'error' : 'normal'}
      placeholder={placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  </div>
);

const DeleteConfirmBar: FC<{
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  children: ReactNode;
}> = ({ busy, onCancel, onConfirm, children }) => (
  <div className="border-state-danger-border bg-state-danger-bg/40 shrink-0 space-y-2 border-t p-2.5">
    <p className="text-state-danger-text text-xs font-medium wrap-anywhere">{children}</p>
    <div className="flex items-center justify-end gap-1.5">
      <Button small disabled={busy} onClick={onCancel}>
        <FormattedMessage defaultMessage="Cancel" />
      </Button>
      <Button small variant="danger" disabled={busy} onClick={onConfirm}>
        <Trash className="h-3.5 w-3.5" />
        <FormattedMessage defaultMessage="Confirm" />
      </Button>
    </div>
  </div>
);

export const CharacterStateEditor: FC<CharacterStateEditorProps> = ({
  spaceId,
  character,
  entries,
  initialEntryId,
  channels,
  logChannelId,
  onChangeLogChannelId,
  onExit,
  ref,
}) => {
  const intl = useIntl();
  const sortedEntries = useMemo(() => sortCounterEntries(entries), [entries]);
  const { data: scopeEntries } = useQueryEntries(spaceId, character.scopeId);
  const { busy, error, clearError, createState, saveState, moveState, deleteStates } =
    useCharacterStateEditorMutation({
      spaceId,
      character,
      entries,
    });

  const [selection, setSelection] = useState<SelectionTarget>(
    initialEntryId != null ? { type: 'EXISTING', entryId: initialEntryId } : { type: 'AUTO_FIRST' },
  );
  const [narrowManageListOpen, setNarrowManageListOpen] = useState(initialEntryId == null);
  const [quickCreateName, setQuickCreateName] = useState('');
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const [bulkDelete, setBulkDelete] = useState<BulkDeleteState | null>(null);

  const [editSession, setEditSession] = useState<EditorDraftState | null>(null);
  const [aliasError, setAliasError] = useState<string | null>(null);
  const [pendingNav, setPendingNav] = useState<PendingNavigation | null>(null);

  const { selectedEntry, isRemotelyDeleted, effectiveSelection } = useMemo(
    () =>
      resolveEditorTarget({
        editSession,
        selection,
        entries,
        sortedEntries,
      }),
    [editSession, entries, selection, sortedEntries],
  );

  const liveBaseline = useMemo<StateBaseline | null>(
    () => (selectedEntry != null ? baselineFromEntry(selectedEntry) : null),
    [selectedEntry],
  );

  const activeSession: EditorDraftState =
    editSession ??
    (liveBaseline != null && selectedEntry != null
      ? sessionFromBaseline(selectedEntry.id, liveBaseline)
      : blankSession());

  const { draft, valueInput, maxInput, minInput, aliasDraft, baseline } = activeSession;

  const clearEditorSession = useCallback(() => {
    setEditSession(null);
    setConfirmingDeleteId(null);
    setAliasError(null);
    setPendingNav(null);
    clearError();
  }, [clearError]);

  const updateSession = useCallback(
    (updater: (current: EditorDraftState) => EditorDraftState) => {
      if (
        editSession == null &&
        selectedEntry != null &&
        (selection.type !== 'EXISTING' || selection.entryId !== selectedEntry.id)
      ) {
        setSelection({ type: 'EXISTING', entryId: selectedEntry.id });
      }
      setEditSession((prev) =>
        applyEditorSessionUpdate({
          prev,
          selectedEntry,
          entries,
          sortedEntries,
          updater,
        }),
      );
    },
    [editSession, entries, selectedEntry, selection, sortedEntries],
  );

  const updateDraft = useCallback(
    (updater: (current: StateDraftValues) => StateDraftValues) => {
      updateSession((current) => ({ ...current, draft: updater(current.draft) }));
    },
    [updateSession],
  );

  const isCreating = effectiveSelection?.type === 'NEW';
  const { parsedValue, parsedMax, parsedMin, hasChanges } = evaluateSession(activeSession);
  const isDirty =
    isCreating || isRemotelyDeleted || (selectedEntry != null && baseline != null && hasChanges);
  const hasRemoteUpdate =
    !isCreating &&
    !isRemotelyDeleted &&
    isDirty &&
    selectedEntry != null &&
    baseline != null &&
    (selectedEntry.metadataVersion !== baseline.metadataVersion ||
      (selectedEntry.component?.version ?? '') !== baseline.componentVersion);

  const selectedEntryId = selectedEntry?.id ?? null;
  const otherIdentifiers = useMemo(
    () => collectOtherScopeIdentifiers(scopeEntries ?? sortedEntries, selectedEntryId),
    [scopeEntries, selectedEntryId, sortedEntries],
  );

  const trimmedKey = draft.key.trim();
  const keyValid = isValidEntryKey(trimmedKey);
  const keyConflict =
    keyValid &&
    (otherIdentifiers.has(normalizeVariableLookupKey(trimmedKey)) ||
      draft.aliases.some(
        (alias) => normalizeVariableLookupKey(alias) === normalizeVariableLookupKey(trimmedKey),
      ));
  const displayNameValid = isValidEntryDisplayName(draft.displayName);
  const numbersValid =
    typeof parsedValue === 'number' && parsedMax !== 'INVALID' && parsedMin !== 'INVALID';
  const canSave =
    (isCreating || isDirty) &&
    keyValid &&
    !keyConflict &&
    displayNameValid &&
    numbersValid &&
    !busy;

  const validateAliasCandidate = (
    raw: string,
  ): { ok: true; alias: string } | { ok: false; error: string } => {
    const candidate = raw.trim();
    if (draft.aliases.length >= MAX_ENTRY_ALIASES) {
      return {
        ok: false,
        error: intl.formatMessage(
          { defaultMessage: 'Maximum of {max} aliases reached.' },
          { max: MAX_ENTRY_ALIASES },
        ),
      };
    }
    if (!isValidEntryKey(candidate)) {
      return {
        ok: false,
        error: intl.formatMessage({
          defaultMessage:
            'Use 1–64 letters, numbers, emoji, or supported punctuation, without spaces.',
        }),
      };
    }
    const normalized = normalizeVariableLookupKey(candidate);
    if (
      normalized === normalizeVariableLookupKey(trimmedKey) ||
      draft.aliases.some((alias) => normalizeVariableLookupKey(alias) === normalized) ||
      otherIdentifiers.has(normalized)
    ) {
      return {
        ok: false,
        error: intl.formatMessage({ defaultMessage: 'This identifier is already in use.' }),
      };
    }
    return { ok: true, alias: candidate };
  };

  const displayNameTrimmed = normalizeEntryDisplayName(draft.displayName);
  const showDisplayNameSuggestion = validateAliasCandidate(displayNameTrimmed).ok;

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const activeBulkDelete = sortedEntries.length > 0 ? bulkDelete : null;
  const bulkSelectedEntries = useMemo(
    () => sortedEntries.filter((entry) => bulkDelete?.selectedIds.has(entry.id) === true),
    [bulkDelete, sortedEntries],
  );
  const bulkSelectedIds = useMemo(
    () => new Set(bulkSelectedEntries.map((entry) => entry.id)),
    [bulkSelectedEntries],
  );
  const allSelectedForDelete = bulkSelectedEntries.length === sortedEntries.length;

  const setConfirmingBulkDelete = (confirming: boolean) =>
    setBulkDelete((prev) => prev && { ...prev, confirming });

  const exitBulkDeleteMode = () => {
    setBulkDelete(null);
    clearError();
  };

  const handleToggleBulkEntry = (entryId: string, shiftKey: boolean) => {
    const indexOf = (id: string | null) => sortedEntries.findIndex((entry) => entry.id === id);
    const currentIndex = indexOf(entryId);
    const anchorIndex = shiftKey ? indexOf(bulkDelete?.anchorId ?? null) : -1;
    const start = anchorIndex >= 0 ? Math.min(anchorIndex, currentIndex) : currentIndex;
    const end = Math.max(anchorIndex, currentIndex);
    const shouldCheck = !bulkSelectedIds.has(entryId);
    const selectedIds = new Set(bulkSelectedIds);
    for (const { id } of sortedEntries.slice(start, end + 1)) {
      if (shouldCheck) {
        selectedIds.add(id);
      } else {
        selectedIds.delete(id);
      }
    }
    setBulkDelete({ selectedIds, anchorId: entryId, confirming: false });
  };

  const handleToggleSelectAll = () => {
    setBulkDelete({
      ...EMPTY_BULK_DELETE,
      selectedIds: new Set(allSelectedForDelete ? [] : sortedEntries.map((entry) => entry.id)),
    });
  };

  // Memoized because every keystroke in the form re-renders the editor.
  const entryOptions = useMemo(
    () =>
      sortedEntries.map((entry) => {
        const counter = readCounterPayload(entry.component);
        return (
          <option key={entry.id} value={entry.id}>
            {entryLabel(entry)}
            {counter != null && ` (${formatCounterSide(counter.value, counter.max)})`}
          </option>
        );
      }),
    [sortedEntries],
  );

  const selectFallback = (fallback: EntryComponentMatch | undefined) => {
    setSelection(fallback != null ? { type: 'EXISTING', entryId: fallback.id } : { type: 'NONE' });
    clearEditorSession();
  };

  const handleConfirmBulkDelete = async () => {
    if (bulkSelectedEntries.length === 0) return;
    const ok = await deleteStates(bulkSelectedEntries);
    if (!ok) {
      setConfirmingBulkDelete(false);
      return;
    }
    const remaining = sortedEntries.filter((entry) => !bulkSelectedIds.has(entry.id));
    setBulkDelete(null);
    if (selectedEntryId != null && bulkSelectedIds.has(selectedEntryId)) {
      selectFallback(remaining[0]);
    }
    if (remaining.length === 0) setNarrowManageListOpen(true);
  };

  const applyNavigation = useCallback(
    (nav: PendingNavigation) => {
      setPendingNav(null);
      if (nav.type === 'EXIT') {
        onExit();
        return;
      }
      if (nav.type === 'OPEN_MANAGE_LIST') {
        clearEditorSession();
        setNarrowManageListOpen(true);
        return;
      }
      if (nav.type === 'ENTER_BULK_DELETE') {
        clearEditorSession();
        setBulkDelete(EMPTY_BULK_DELETE);
        setNarrowManageListOpen(true);
        return;
      }
      if (nav.type === 'CREATE') {
        setSelection({ type: 'NEW' });
        setEditSession(blankSession(nav.key.trim()));
        setAliasError(null);
        clearError();
        setQuickCreateName('');
        setNarrowManageListOpen(false);
        return;
      }
      const target = sortedEntries.find((entry) => entry.id === nav.entryId);
      if (target != null) {
        setSelection({ type: 'EXISTING', entryId: target.id });
        clearEditorSession();
        setNarrowManageListOpen(false);
      }
    },
    [clearEditorSession, clearError, onExit, sortedEntries],
  );

  const requestNavigation = useCallback(
    (nav: PendingNavigation) => {
      if (nav.type === 'SELECT' && nav.entryId === selectedEntryId) {
        setNarrowManageListOpen(false);
        return;
      }
      if (isDirty) {
        setPendingNav(nav);
      } else {
        applyNavigation(nav);
      }
    },
    [applyNavigation, isDirty, selectedEntryId],
  );

  useImperativeHandle(
    ref,
    () => ({
      requestExit: () => requestNavigation({ type: 'EXIT' }),
    }),
    [requestNavigation],
  );

  const handleSave = async (): Promise<boolean> => {
    if (!canSave || typeof parsedValue !== 'number') return false;
    let nextAliases = draft.aliases;
    if (aliasDraft.trim() !== '') {
      const check = validateAliasCandidate(aliasDraft);
      if (!check.ok) {
        setAliasError(check.error);
        return false;
      }
      nextAliases = [...draft.aliases, check.alias];
    }
    const payload: StateDraftValues = {
      ...draft,
      aliases: nextAliases,
      key: trimmedKey,
      displayName: normalizeEntryDisplayName(draft.displayName),
      value: parsedValue,
      min: parsedMin,
      max: parsedMax,
    };
    if (isCreating || isRemotelyDeleted) {
      const created = await createState(payload);
      if (created == null) return false;
      setSelection({ type: 'EXISTING', entryId: created.id });
      clearEditorSession();
      return true;
    }
    if (selectedEntry == null || baseline == null) return false;
    const result = await saveState(selectedEntry, baseline, payload, logChannelId);
    if (result.ok) {
      clearEditorSession();
    } else if (result.baseline !== baseline) {
      setEditSession((prev) =>
        prev != null
          ? { ...prev, baseline: result.baseline }
          : sessionFromBaseline(selectedEntry.id, result.baseline),
      );
    }
    return result.ok;
  };

  const handleSaveAndContinue = async () => {
    const nav = pendingNav;
    const ok = await handleSave();
    if (ok && nav != null) {
      applyNavigation(nav);
    } else if (!ok) {
      setNarrowManageListOpen(false);
    }
  };

  const handleCommitAlias = () => {
    if (aliasDraft.trim() === '') return;
    const check = validateAliasCandidate(aliasDraft);
    if (!check.ok) {
      setAliasError(check.error);
      return;
    }
    updateSession((current) => ({
      ...current,
      aliasDraft: '',
      draft: { ...current.draft, aliases: [...current.draft.aliases, check.alias] },
    }));
    setAliasError(null);
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (over == null || active.id === over.id) return;
    const activeId = String(active.id);
    void moveState(activeId, String(over.id)).then((result) => {
      if (result == null) return;
      const { moved, previousMetadataVersion } = result;
      if (moved.id === selectedEntryId) {
        setEditSession((prev) =>
          prev != null &&
          prev.baseline != null &&
          prev.baseline.metadataVersion === previousMetadataVersion
            ? {
                ...prev,
                baseline: {
                  ...prev.baseline,
                  metadataVersion: moved.metadataVersion,
                },
              }
            : prev,
        );
      }
    });
  };

  const handleDelete = async () => {
    if (selectedEntry == null) return;
    const idx = sortedEntries.findIndex((entry) => entry.id === selectedEntry.id);
    const ok = await deleteStates([selectedEntry]);
    setConfirmingDeleteId(null);
    if (!ok) return;
    const remaining = sortedEntries.filter((entry) => entry.id !== selectedEntry.id);
    selectFallback(remaining[Math.min(idx, remaining.length - 1)]);
    if (remaining.length === 0) setNarrowManageListOpen(true);
  };

  return (
    <div className="border-border-subtle flex min-h-0 flex-1 flex-col border-t">
      {pendingNav != null && (
        <div className="border-state-warning-border bg-state-warning-bg/70 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2 text-xs">
          <span className="text-state-warning-text font-medium">
            <FormattedMessage defaultMessage="You have unsaved changes." />
          </span>
          <div className="flex items-center gap-1.5">
            <Button small disabled={busy} onClick={() => applyNavigation(pendingNav)}>
              <FormattedMessage defaultMessage="Discard" />
            </Button>
            <Button
              small
              variant="primary"
              disabled={!canSave}
              onClick={() => void handleSaveAndContinue()}
            >
              <FormattedMessage defaultMessage="Save & continue" />
            </Button>
          </div>
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 @[32rem]:grid-cols-[14.5rem_minmax(0,1fr)]">
        {/* Left master list */}
        <aside
          className={clsx(
            'border-border-subtle bg-surface-canvas min-h-0 flex-col @[32rem]:border-r',
            narrowManageListOpen || activeBulkDelete != null ? 'flex' : 'hidden @[32rem]:flex',
          )}
        >
          {activeBulkDelete != null ? (
            <div className="border-border-subtle flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleToggleSelectAll}
                className="text-text-link hover:text-text-link-hover cursor-pointer text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50"
              >
                {allSelectedForDelete ? (
                  <FormattedMessage defaultMessage="Deselect all" />
                ) : (
                  <FormattedMessage defaultMessage="Select all" />
                )}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={exitBulkDeleteMode}
                className="text-text-secondary hover:text-text-primary cursor-pointer text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50"
              >
                <FormattedMessage defaultMessage="Cancel" />
              </button>
            </div>
          ) : (
            <div className="border-border-subtle flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2">
              <span className="text-text-muted text-xs font-medium tabular-nums">
                <FormattedMessage
                  defaultMessage="All ({count})"
                  values={{ count: sortedEntries.length }}
                />
              </span>
              {sortedEntries.length >= 2 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => requestNavigation({ type: 'ENTER_BULK_DELETE' })}
                  className="text-text-secondary hover:text-text-primary cursor-pointer text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <FormattedMessage defaultMessage="Bulk delete" />
                </button>
              )}
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto p-2.5">
            {activeBulkDelete != null ? (
              <div className="space-y-1">
                {sortedEntries.map((entry) => (
                  <BulkSelectableRow
                    key={entry.id}
                    entry={entry}
                    disabled={busy}
                    isChecked={bulkSelectedIds.has(entry.id)}
                    onToggle={(shiftKey) => handleToggleBulkEntry(entry.id, shiftKey)}
                  />
                ))}
              </div>
            ) : (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                modifiers={[restrictToVerticalAxis]}
                onDragEnd={handleDragEnd}
              >
                <SortableContext
                  items={sortedEntries.map((entry) => entry.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="space-y-1">
                    {sortedEntries.length === 0 && !isCreating && (
                      <div className="text-text-muted py-6 text-center text-sm">
                        <FormattedMessage defaultMessage="No states have been added yet." />
                      </div>
                    )}
                    {sortedEntries.map((entry) => (
                      <SortableMasterRow
                        key={entry.id}
                        entry={entry}
                        disabled={busy}
                        isSelected={entry.id === selectedEntryId}
                        isDirty={isDirty && entry.id === selectedEntryId}
                        onSelect={() => requestNavigation({ type: 'SELECT', entryId: entry.id })}
                      />
                    ))}
                    {(isCreating || isRemotelyDeleted) && (
                      <div className="border-border-strong bg-surface-selectable-selected flex items-center gap-1 rounded-sm border border-dashed px-2.5 py-1.5 text-sm font-medium">
                        <span className="truncate">
                          * {trimmedKey || <FormattedMessage defaultMessage="New state" />}
                        </span>
                      </div>
                    )}
                  </div>
                </SortableContext>
              </DndContext>
            )}

            {activeBulkDelete != null && error != null && (
              <div className="mt-2">
                <ErrorMessageBox>
                  <span className="text-state-danger-text text-xs">{error}</span>
                </ErrorMessageBox>
              </div>
            )}
          </div>

          {activeBulkDelete != null ? (
            activeBulkDelete.confirming ? (
              <DeleteConfirmBar
                busy={busy}
                onCancel={() => setConfirmingBulkDelete(false)}
                onConfirm={() => void handleConfirmBulkDelete()}
              >
                <FormattedMessage
                  defaultMessage="Delete {count, plural, one {# state} other {# states}} permanently?"
                  values={{ count: bulkSelectedEntries.length }}
                />
              </DeleteConfirmBar>
            ) : (
              <div className="border-border-subtle flex min-h-13 shrink-0 items-center border-t px-2.5 py-2">
                <Button
                  small
                  variant="danger"
                  className="w-full"
                  disabled={busy || bulkSelectedEntries.length === 0}
                  onClick={() => setConfirmingBulkDelete(true)}
                >
                  <Trash className="h-3.5 w-3.5" />
                  <FormattedMessage
                    defaultMessage="Delete selected ({count})"
                    values={{ count: bulkSelectedEntries.length }}
                  />
                </Button>
              </div>
            )
          ) : (
            <form
              className="border-border-subtle flex min-h-13 shrink-0 items-center gap-1.5 border-t px-2.5 py-2"
              onSubmit={(event) => {
                event.preventDefault();
                requestNavigation({ type: 'CREATE', key: quickCreateName.trim() });
              }}
            >
              <TextInput
                small
                className="min-w-0 flex-1 font-mono"
                aria-label={intl.formatMessage({ defaultMessage: 'Key' })}
                placeholder={intl.formatMessage({ defaultMessage: 'spell_slot' })}
                value={quickCreateName}
                disabled={busy}
                onChange={(event) => setQuickCreateName(event.target.value)}
              />
              <Button type="submit" small disabled={busy} className="shrink-0 px-2.5">
                <Plus className="h-3.5 w-3.5" />
                <FormattedMessage defaultMessage="New state" />
              </Button>
            </form>
          )}
        </aside>

        {/* Right detail inspector */}
        {activeBulkDelete != null ? (
          <div className="hidden min-h-0 min-w-0 flex-col gap-3 overflow-y-auto p-5 @[32rem]:flex">
            <div className="max-w-xl space-y-1.5">
              <h4 className="text-text-primary text-sm font-bold">
                <FormattedMessage
                  defaultMessage="Selected for deletion ({count})"
                  values={{ count: bulkSelectedEntries.length }}
                />
              </h4>
              <p className="text-text-muted text-sm leading-relaxed">
                {bulkSelectedEntries.length === 0 ? (
                  <FormattedMessage defaultMessage="Select states on the left to remove them in one batch. Hold Shift to select a range." />
                ) : (
                  <FormattedMessage defaultMessage="The following states will be permanently deleted and cannot be recovered." />
                )}
              </p>
            </div>
            {bulkSelectedEntries.length > 0 && (
              <div className="flex max-w-xl flex-wrap gap-1.5">
                {bulkSelectedEntries.map((entry) => (
                  <Badge key={entry.id} className="font-mono">
                    {entryLabel(entry)}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        ) : (
          <form
            className={clsx(
              'min-h-0 min-w-0 flex-col',
              narrowManageListOpen ? 'hidden @[32rem]:flex' : 'flex',
            )}
            onSubmit={(event) => {
              event.preventDefault();
              void handleSave();
            }}
          >
            <div className="border-border-subtle bg-surface-canvas flex shrink-0 items-center gap-1.5 border-b px-3 py-2 @[32rem]:hidden">
              {sortedEntries.length > 0 && (
                <ButtonInline
                  small
                  className="shrink-0 gap-1 px-2"
                  disabled={busy}
                  onClick={() => requestNavigation({ type: 'OPEN_MANAGE_LIST' })}
                >
                  <List className="h-3.5 w-3.5" />
                  <span>
                    <FormattedMessage defaultMessage="State list" />
                  </span>
                </ButtonInline>
              )}
              <div className="min-w-0 flex-1">
                <Select
                  small
                  aria-label={intl.formatMessage({ defaultMessage: 'Select state' })}
                  value={
                    isCreating
                      ? '__NEW__'
                      : isRemotelyDeleted
                        ? '__DELETED__'
                        : (selectedEntryId ?? '')
                  }
                  disabled={
                    busy || (sortedEntries.length === 0 && !isCreating && !isRemotelyDeleted)
                  }
                  onChange={(event) => {
                    const nextId = event.target.value;
                    if (nextId !== '' && nextId !== '__NEW__' && nextId !== '__DELETED__') {
                      requestNavigation({ type: 'SELECT', entryId: nextId });
                    }
                  }}
                >
                  {sortedEntries.length === 0 && !isCreating && !isRemotelyDeleted && (
                    <option value="">{intl.formatMessage({ defaultMessage: 'No states' })}</option>
                  )}
                  {entryOptions}
                  {(isCreating || isRemotelyDeleted) && (
                    <option value={isCreating ? '__NEW__' : '__DELETED__'}>
                      * {trimmedKey || intl.formatMessage({ defaultMessage: 'New state' })}
                    </option>
                  )}
                </Select>
              </div>
              <ButtonInline
                small
                className="shrink-0 px-2"
                disabled={busy}
                title={intl.formatMessage({ defaultMessage: 'New state' })}
                aria-label={intl.formatMessage({ defaultMessage: 'New state' })}
                onClick={() => requestNavigation({ type: 'CREATE', key: '' })}
              >
                <Plus className="h-3.5 w-3.5" />
              </ButtonInline>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <div className="max-w-xl space-y-4">
                {effectiveSelection == null ? (
                  <div className="space-y-3 py-12 text-center">
                    <p className="text-text-muted text-sm">
                      <FormattedMessage defaultMessage="Select a state on the left or create a new one." />
                    </p>
                    <div className="@[32rem]:hidden">
                      <Button
                        small
                        disabled={busy}
                        onClick={() => requestNavigation({ type: 'CREATE', key: '' })}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <FormattedMessage defaultMessage="New state" />
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="character-state-display-name"
                        className="text-text-secondary block text-sm font-medium"
                      >
                        <FormattedMessage defaultMessage="Display name" />
                      </label>
                      <TextInput
                        small
                        id="character-state-display-name"
                        className="w-full"
                        disabled={busy}
                        variant={displayNameValid ? 'normal' : 'error'}
                        placeholder={intl.formatMessage({ defaultMessage: 'Uses key if empty' })}
                        value={draft.displayName}
                        onChange={(event) =>
                          updateDraft((current) => ({
                            ...current,
                            displayName: event.target.value,
                          }))
                        }
                      />
                      {!displayNameValid && (
                        <span className="text-state-danger-text text-xs">
                          <FormattedMessage defaultMessage="Use up to 32 characters, or leave empty to use the key." />
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      <CounterNumberField
                        id="character-state-current"
                        label={<FormattedMessage defaultMessage="Current" />}
                        value={valueInput}
                        invalid={typeof parsedValue !== 'number'}
                        disabled={busy}
                        onChange={(valueInput) =>
                          updateSession((current) => ({ ...current, valueInput }))
                        }
                      />
                      <CounterNumberField
                        id="character-state-min"
                        label={<FormattedMessage defaultMessage="Min" />}
                        value={minInput}
                        invalid={parsedMin === 'INVALID'}
                        placeholder={intl.formatMessage({ defaultMessage: 'None' })}
                        disabled={busy}
                        onChange={(minInput) =>
                          updateSession((current) => ({ ...current, minInput }))
                        }
                      />
                      <CounterNumberField
                        id="character-state-max"
                        label={<FormattedMessage defaultMessage="Max" />}
                        value={maxInput}
                        invalid={parsedMax === 'INVALID'}
                        placeholder={intl.formatMessage({ defaultMessage: 'None' })}
                        disabled={busy}
                        onChange={(maxInput) =>
                          updateSession((current) => ({ ...current, maxInput }))
                        }
                      />
                    </div>

                    {!isCreating && !isRemotelyDeleted && (
                      <LogChannelSelect
                        channels={channels}
                        channelId={logChannelId}
                        onChange={onChangeLogChannelId}
                        disabled={busy}
                      />
                    )}

                    <div className="border-border-subtle space-y-4 border-t pt-4">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="character-state-key"
                          className="text-text-secondary block text-sm font-medium"
                        >
                          <FormattedMessage defaultMessage="Key" />
                        </label>
                        <TextInput
                          small
                          id="character-state-key"
                          className="w-full font-mono"
                          disabled={busy}
                          variant={!keyValid || keyConflict ? 'error' : 'normal'}
                          placeholder={intl.formatMessage({ defaultMessage: 'spell_slot' })}
                          value={draft.key}
                          onChange={(event) =>
                            updateDraft((current) => ({ ...current, key: event.target.value }))
                          }
                        />
                        <p className="text-text-muted text-xs leading-relaxed">
                          <FormattedMessage defaultMessage="Primary identifier used by the system, without spaces." />
                        </p>
                        {trimmedKey !== '' && !keyValid && (
                          <span className="text-state-danger-text block text-xs">
                            <FormattedMessage defaultMessage="Use 1–64 letters, numbers, emoji, or supported punctuation, without spaces." />
                          </span>
                        )}
                        {keyConflict && (
                          <span className="text-state-danger-text block text-xs">
                            <FormattedMessage defaultMessage="This identifier is already in use." />
                          </span>
                        )}
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="character-state-alias-input"
                            className="text-text-secondary text-sm font-medium"
                          >
                            <FormattedMessage defaultMessage="Aliases" />
                          </label>
                          <span className="text-text-muted font-mono text-xs tabular-nums">
                            {draft.aliases.length} / {MAX_ENTRY_ALIASES}
                          </span>
                        </div>

                        {(draft.aliases.length > 0 || showDisplayNameSuggestion) && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {draft.aliases.map((alias) => (
                              <Badge
                                key={alias}
                                title={intl.formatMessage({ defaultMessage: 'Remove alias' })}
                                aria-label={intl.formatMessage(
                                  { defaultMessage: 'Remove alias {alias}' },
                                  { alias },
                                )}
                                onClick={
                                  busy
                                    ? undefined
                                    : () => {
                                        updateDraft((current) => ({
                                          ...current,
                                          aliases: current.aliases.filter((item) => item !== alias),
                                        }));
                                        setAliasError(null);
                                      }
                                }
                                className="items-center gap-1.5 px-2 py-0.5 font-mono text-sm!"
                              >
                                <span>{alias}</span>
                                <X className="text-text-muted h-3.5 w-3.5 shrink-0" />
                              </Badge>
                            ))}
                            {showDisplayNameSuggestion && (
                              <Badge
                                onClick={
                                  busy
                                    ? undefined
                                    : () => {
                                        updateDraft((current) => ({
                                          ...current,
                                          aliases: [...current.aliases, displayNameTrimmed],
                                        }));
                                        setAliasError(null);
                                      }
                                }
                                className="border-dashed px-2 py-0.5 text-sm!"
                              >
                                <FormattedMessage
                                  defaultMessage='+ Add "{name}" as alias'
                                  values={{ name: displayNameTrimmed }}
                                />
                              </Badge>
                            )}
                          </div>
                        )}

                        <div className="flex items-center gap-1.5">
                          <TextInput
                            small
                            id="character-state-alias-input"
                            className="min-w-0 flex-1 font-mono"
                            disabled={busy || draft.aliases.length >= MAX_ENTRY_ALIASES}
                            variant={aliasError != null ? 'error' : 'normal'}
                            placeholder={
                              draft.aliases.length >= MAX_ENTRY_ALIASES
                                ? intl.formatMessage(
                                    { defaultMessage: 'Maximum of {max} aliases reached.' },
                                    { max: MAX_ENTRY_ALIASES },
                                  )
                                : intl.formatMessage({ defaultMessage: 'Enter an alias' })
                            }
                            value={aliasDraft}
                            onChange={(event) => {
                              const nextAliasDraft = event.target.value;
                              updateSession((current) => ({
                                ...current,
                                aliasDraft: nextAliasDraft,
                              }));
                              if (aliasError != null) setAliasError(null);
                            }}
                            onKeyDown={(event) => {
                              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                              if (event.key === 'Enter') {
                                event.preventDefault();
                                handleCommitAlias();
                              }
                            }}
                          />
                          <Button
                            small
                            disabled={
                              busy ||
                              draft.aliases.length >= MAX_ENTRY_ALIASES ||
                              aliasDraft.trim() === ''
                            }
                            onClick={handleCommitAlias}
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <FormattedMessage defaultMessage="Add" />
                          </Button>
                        </div>

                        {aliasError != null && (
                          <span className="text-state-danger-text block text-xs">{aliasError}</span>
                        )}

                        <p className="text-text-muted text-xs leading-relaxed">
                          <FormattedMessage defaultMessage="Also matched by commands—handy for shorthands or localized names." />
                        </p>
                      </div>

                      <StateCommandExamples
                        key={selectedEntryId ?? 'new'}
                        name={trimmedKey || 'key'}
                        alias={draft.aliases[0]}
                      />
                    </div>

                    {isRemotelyDeleted && (
                      <div className="border-state-warning-border bg-state-warning-bg/50 text-state-warning-text rounded-sm border border-dashed px-3 py-2 text-xs">
                        <FormattedMessage defaultMessage="This state was deleted elsewhere. Save to recreate it, or discard your changes." />
                      </div>
                    )}

                    {hasRemoteUpdate && (
                      <div className="border-state-warning-border bg-state-warning-bg/50 text-state-warning-text rounded-sm border px-3 py-2 text-xs">
                        <FormattedMessage defaultMessage="This state was updated elsewhere. Saving may conflict; click Reset to load the latest values." />
                      </div>
                    )}

                    {error != null && (
                      <ErrorMessageBox>
                        <span className="text-state-danger-text text-xs">{error}</span>
                      </ErrorMessageBox>
                    )}
                  </>
                )}
              </div>
            </div>

            {selectedEntry != null && confirmingDeleteId === selectedEntry.id ? (
              <DeleteConfirmBar
                busy={busy}
                onCancel={() => setConfirmingDeleteId(null)}
                onConfirm={() => void handleDelete()}
              >
                <FormattedMessage
                  defaultMessage='Delete "{name}" permanently?'
                  values={{ name: entryLabel(selectedEntry) }}
                />
              </DeleteConfirmBar>
            ) : effectiveSelection != null ? (
              <div className="border-border-subtle bg-pane-bg flex min-h-13 shrink-0 flex-wrap items-center gap-2 border-t px-5 py-2">
                {!(isCreating || isRemotelyDeleted) && (
                  <Button
                    small
                    variant="danger"
                    disabled={busy}
                    onClick={() => setConfirmingDeleteId(selectedEntryId)}
                  >
                    <Trash className="h-3.5 w-3.5" />
                    <FormattedMessage defaultMessage="Delete state" />
                  </Button>
                )}
                <div className="ml-auto flex items-center gap-2">
                  {isCreating || isRemotelyDeleted ? (
                    <Button
                      small
                      disabled={busy}
                      onClick={() => {
                        selectFallback(sortedEntries[0]);
                        setNarrowManageListOpen(true);
                      }}
                    >
                      {isRemotelyDeleted ? (
                        <FormattedMessage defaultMessage="Discard" />
                      ) : (
                        <FormattedMessage defaultMessage="Cancel" />
                      )}
                    </Button>
                  ) : (
                    <Button
                      small
                      disabled={busy || !isDirty}
                      onClick={() => {
                        clearEditorSession();
                      }}
                    >
                      <Undo2 className="h-3.5 w-3.5" />
                      <FormattedMessage defaultMessage="Reset" />
                    </Button>
                  )}
                  <Button type="submit" small variant="primary" disabled={!canSave}>
                    <Save className="h-3.5 w-3.5" />
                    <FormattedMessage defaultMessage="Save" />
                  </Button>
                </div>
              </div>
            ) : null}
          </form>
        )}
      </div>
    </div>
  );
};
