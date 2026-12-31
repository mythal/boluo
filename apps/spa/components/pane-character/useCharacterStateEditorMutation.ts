import type { Character, Entry, EntryComponentMatch } from '@boluo/api';
import { patch, post, put } from '@boluo/api-browser';
import { COUNTER_COMPONENT_TYPE, readCounterPayload } from '@boluo/components/counter';
import { entryQueryKeys } from '@boluo/hooks/entryQueryKeys';
import { explainError } from '@boluo/locale/errors';
import { unwrap } from '@boluo/utils/result';
import { useCallback, useMemo, useState } from 'react';
import { useIntl } from 'react-intl';
import { useSWRConfig } from 'swr';
import { buildRemoveOperations } from '../../entries/batch';
import { refreshEntries } from '../../entries/cache';
import { normalizeEntryDisplayName, sortEntries } from '../../entries/metadata';
import { planEntryMove } from '../../entries/reorder';
import { entriesFromMatches } from '../../entries/scope-entries';
import type { StateBaseline, StateDraftValues } from './character-state-editor-session';
import { withStateChangeLog } from './state-change-log';
import { buildCounterPayload } from './state-mutations';

export interface SaveStateResult {
  ok: boolean;
  baseline: StateBaseline;
}

interface Options {
  spaceId: string;
  character: Character;
  entries: EntryComponentMatch[] | undefined;
}

export const useCharacterStateEditorMutation = ({ spaceId, character, entries }: Options) => {
  const intl = useIntl();
  const { mutate } = useSWRConfig();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const queryKey = useMemo(
    () => entryQueryKeys.byComponent(spaceId, character.scopeId, COUNTER_COMPONENT_TYPE),
    [character.scopeId, spaceId],
  );

  const createState = useCallback(
    async (draft: StateDraftValues): Promise<Entry | null> => {
      setBusy(true);
      setError(null);
      try {
        const created = await post('/entries/create', null, {
          spaceId,
          scopeId: character.scopeId,
          key: draft.key.trim(),
          aliases: draft.aliases.map((alias) => alias.trim()).filter(Boolean),
          displayName: normalizeEntryDisplayName(draft.displayName),
          referenceDocumentId: null,
          components: {
            [COUNTER_COMPONENT_TYPE]: buildCounterPayload({
              value: draft.value,
              min: draft.min,
              max: draft.max,
            }),
          },
          tags: [],
          beforeEntryId: null,
          messageId: null,
        }).then(unwrap);
        await refreshEntries(mutate, spaceId, character.scopeId);
        return created;
      } catch (cause) {
        setError(explainError(intl, cause));
        return null;
      } finally {
        setBusy(false);
      }
    },
    [character.scopeId, intl, mutate, spaceId],
  );

  const saveState = useCallback(
    async (
      entry: EntryComponentMatch,
      baseline: StateBaseline,
      draft: StateDraftValues,
      logChannelId: string | null,
    ): Promise<SaveStateResult> => {
      const nextKey = draft.key.trim();
      const nextDisplayName = normalizeEntryDisplayName(draft.displayName);
      const nextAliases = draft.aliases.map((alias) => alias.trim()).filter(Boolean);
      const base = baseline.values;
      const metadataChanged =
        nextKey !== base.key ||
        nextDisplayName !== normalizeEntryDisplayName(base.displayName) ||
        nextAliases.length !== base.aliases.length ||
        nextAliases.some((alias, index) => alias !== base.aliases[index]);
      const counterChanged =
        draft.value !== base.value ||
        (draft.min ?? null) !== (base.min ?? null) ||
        (draft.max ?? null) !== (base.max ?? null);

      if (!metadataChanged && !counterChanged) {
        return { ok: true, baseline };
      }

      let currentBaseline: StateBaseline = baseline;

      setBusy(true);
      setError(null);
      try {
        if (metadataChanged) {
          const editedEntry = await put('/entries/edit', null, {
            spaceId,
            scopeId: character.scopeId,
            entryId: entry.id,
            expectedMetadataVersion: currentBaseline.metadataVersion,
            messageId: null,
            key: nextKey,
            aliases: nextAliases,
            displayName: nextDisplayName,
            referenceDocumentId: entry.referenceDocumentId,
            tags: entry.tags,
          }).then(unwrap);
          currentBaseline = {
            ...currentBaseline,
            metadataVersion: editedEntry.metadataVersion,
            values: {
              ...currentBaseline.values,
              key: editedEntry.key,
              displayName: normalizeEntryDisplayName(editedEntry.displayName),
              aliases: [...editedEntry.aliases],
            },
          };
        }
        if (counterChanged) {
          const { componentVersion } = currentBaseline;
          const log =
            logChannelId != null
              ? {
                  spaceId,
                  channelId: logChannelId,
                  character,
                  items: [
                    {
                      entryId: entry.id,
                      key: nextKey,
                      scopeId: entry.scopeId,
                      expectedVersion: componentVersion,
                      beforeValue: base.value,
                      afterValue: draft.value,
                      min: draft.min,
                      max: draft.max,
                    },
                  ],
                }
              : null;
          const patchedEntry = await withStateChangeLog(log, (messageId) =>
            patch('/entries/components', null, {
              spaceId,
              scopeId: character.scopeId,
              entryId: entry.id,
              messageId,
              onEmpty: 'Keep',
              changes: [
                {
                  action: 'SET',
                  componentType: COUNTER_COMPONENT_TYPE,
                  expectedVersion: componentVersion,
                  ...buildCounterPayload({
                    value: draft.value,
                    min: draft.min,
                    max: draft.max,
                  }),
                },
              ],
            }).then(unwrap),
          );
          const nextCounter = readCounterPayload(patchedEntry?.components[COUNTER_COMPONENT_TYPE]);
          currentBaseline = {
            ...currentBaseline,
            componentVersion:
              patchedEntry?.components[COUNTER_COMPONENT_TYPE]?.version ??
              currentBaseline.componentVersion,
            values: {
              ...currentBaseline.values,
              value: nextCounter?.value ?? draft.value,
              min: nextCounter?.min ?? draft.min,
              max: nextCounter?.max ?? draft.max,
            },
          };
        }
        await refreshEntries(mutate, spaceId, character.scopeId, entry.id);
        return { ok: true, baseline: currentBaseline };
      } catch (cause) {
        setError(explainError(intl, cause));
        await refreshEntries(mutate, spaceId, character.scopeId, entry.id);
        return { ok: false, baseline: currentBaseline };
      } finally {
        setBusy(false);
      }
    },
    [character, intl, mutate, spaceId],
  );

  const moveState = useCallback(
    async (
      activeId: string,
      overId: string,
    ): Promise<{ moved: Entry; previousMetadataVersion: string } | null> => {
      const currentEntries = sortEntries(entries);
      const plan = planEntryMove(currentEntries, activeId, overId);
      if (plan == null) return null;
      const { activeEntry, beforeEntryId, optimisticEntries } = plan;
      const previousMetadataVersion = activeEntry.metadataVersion;
      setError(null);
      await mutate(queryKey, optimisticEntries, false).catch(() => undefined);
      try {
        const moved = await put('/entries/move', null, {
          spaceId,
          scopeId: character.scopeId,
          entryId: activeId,
          expectedMetadataVersion: previousMetadataVersion,
          beforeEntryId,
        }).then(unwrap);
        return { moved, previousMetadataVersion };
      } catch (cause) {
        setError(explainError(intl, cause));
        await mutate(queryKey, currentEntries, false).catch(() => undefined);
        return null;
      } finally {
        await refreshEntries(mutate, spaceId, character.scopeId).catch(() => undefined);
      }
    },
    [character.scopeId, entries, intl, mutate, queryKey, spaceId],
  );

  const deleteStates = useCallback(
    async (targets: readonly EntryComponentMatch[]): Promise<boolean> => {
      const operations = buildRemoveOperations(entriesFromMatches(targets), [
        COUNTER_COMPONENT_TYPE,
      ]);
      if (operations.length === 0) return false;
      setBusy(true);
      setError(null);
      try {
        await post('/entries/batch', null, {
          spaceId,
          scopeId: character.scopeId,
          messageId: null,
          operations,
        }).then(unwrap);
        await refreshEntries(mutate, spaceId, character.scopeId);
        return true;
      } catch (cause) {
        setError(explainError(intl, cause));
        await refreshEntries(mutate, spaceId, character.scopeId).catch(() => undefined);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [character.scopeId, intl, mutate, spaceId],
  );

  const clearError = useCallback(() => setError(null), []);

  return {
    busy,
    error,
    clearError,
    createState,
    saveState,
    moveState,
    deleteStates,
  };
};
