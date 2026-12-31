import { get, patch, post, put, uploadMedia } from '@boluo/api-browser';
import type { Entry, EntryComponentPayloadInput } from '@boluo/api';
import {
  type FormulaRollData,
  readRollPayload,
  ROLL_COMPONENT_TYPE,
  type RollData,
  rollPayload,
  type ScriptRollSpec,
} from '@boluo/components/roll';
import { SCRIPT_COMPONENT_TYPE, SCRIPT_MIME_TYPE, scriptPayload } from '@boluo/components/script';
import { explainError } from '@boluo/locale/errors';
import { unwrap } from '@boluo/utils/result';
import { useCallback, useRef, useState } from 'react';
import { useIntl } from 'react-intl';
import { useSWRConfig } from 'swr';
import { buildRemoveOperations } from '../entries/batch';
import { refreshEntries } from '../entries/cache';
import type { ScopeEntry } from '../entries/scope-entries';
import { ensureSharedScope, spaceScopesKey } from '../scopes/space-scopes';
import { isSameMetadata, isSameRoll } from './draft';

export interface ScriptValues extends ScriptRollSpec {
  source: string;
  existingAssetId: string | null;
}

export interface PresetValues {
  key: string;
  aliases: string[];
  data: FormulaRollData | ScriptValues;
}

const presetComponents = (data: RollData): Record<string, EntryComponentPayloadInput> => ({
  [ROLL_COMPONENT_TYPE]: rollPayload(data),
  ...(data.kind === 'script' ? { [SCRIPT_COMPONENT_TYPE]: scriptPayload(data.scriptAssetId) } : {}),
});

export type SavePresetResult = { ok: true } | { ok: false; partiallySaved: ScopeEntry };

interface Options {
  spaceId: string;
  scopeId: string | null;
}

export const usePresetMutation = ({ spaceId, scopeId }: Options) => {
  const intl = useIntl();
  const { mutate } = useSWRConfig();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Kept when saving fails, so that trying again does not create another asset.
  const createdAsset = useRef<{ source: string; assetId: string } | null>(null);
  const uploadScript = useCallback(
    async ({ key, data }: PresetValues): Promise<RollData> => {
      if (data.kind === 'formula') return data;
      const { source, existingAssetId, ...spec } = data;
      if (existingAssetId !== null) return { ...spec, scriptAssetId: existingAssetId };
      if (createdAsset.current?.source !== source) {
        const file = new Blob([source], { type: SCRIPT_MIME_TYPE });
        const media = await uploadMedia(file, `${key}.js`).then(unwrap);
        const asset = await post('/assets/create', null, {
          spaceId,
          mediaId: media.id,
          name: `${key}.js`,
          policy: 'UNLISTED',
        }).then(unwrap);
        createdAsset.current = { source, assetId: asset.id };
      }
      return { ...spec, scriptAssetId: createdAsset.current.assetId };
    },
    [spaceId],
  );

  /** Only saving and deleting need the versions of all components. */
  const loadComponents = useCallback(
    async ({ scopeId, id: entryId }: ScopeEntry): Promise<Partial<Entry['components']>> =>
      (await get('/entries/query', { spaceId, scopeId, entryId }).then(unwrap)).components,
    [spaceId],
  );

  const run = useCallback(
    async (task: () => Promise<void>, onFailure?: () => Promise<void>): Promise<boolean> => {
      setBusy(true);
      setError(null);
      try {
        await task();
        return true;
      } catch (cause) {
        setError(explainError(intl, cause));
        await onFailure?.().catch(() => undefined);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [intl],
  );

  const createPreset = useCallback(
    (values: PresetValues): Promise<boolean> =>
      run(async () => {
        const { key, aliases } = values;
        const data = await uploadScript(values);
        const targetScopeId = scopeId ?? (await ensureSharedScope(spaceId).then(unwrap)).scope.id;
        await post('/entries/create', null, {
          spaceId,
          scopeId: targetScopeId,
          key,
          aliases,
          displayName: '',
          referenceDocumentId: null,
          components: presetComponents(data),
          tags: [],
          beforeEntryId: null,
          messageId: null,
        }).then(unwrap);
        if (scopeId === null) await mutate(spaceScopesKey(spaceId));
        await refreshEntries(mutate, spaceId, targetScopeId);
      }),
    [mutate, run, scopeId, spaceId, uploadScript],
  );

  const savePreset = useCallback(
    async (entry: ScopeEntry, values: PresetValues): Promise<SavePresetResult> => {
      const { key, aliases } = values;
      const target = { spaceId, scopeId: entry.scopeId, entryId: entry.id, messageId: null };
      const savedData = readRollPayload(entry.components[ROLL_COMPONENT_TYPE]);
      const refresh = () => refreshEntries(mutate, spaceId, entry.scopeId, entry.id);
      let partiallySaved = entry;
      const ok = await run(async () => {
        const data = await uploadScript(values);
        if (!isSameMetadata({ key, aliases }, entry)) {
          const edited = await put('/entries/edit', null, {
            ...target,
            expectedMetadataVersion: entry.metadataVersion,
            key,
            aliases,
            displayName: entry.displayName,
            referenceDocumentId: entry.referenceDocumentId,
            tags: entry.tags,
          }).then(unwrap);
          partiallySaved = {
            ...entry,
            key: edited.key,
            aliases: edited.aliases,
            metadataVersion: edited.metadataVersion,
          };
        }
        if (savedData === null || !isSameRoll(data, savedData)) {
          const script =
            data.kind === 'script' ? (await loadComponents(entry))[SCRIPT_COMPONENT_TYPE] : null;
          const versions: Record<string, string | undefined> = {
            // The one that was edited, so that a change by someone else is a conflict.
            [ROLL_COMPONENT_TYPE]: entry.components[ROLL_COMPONENT_TYPE]?.version,
            [SCRIPT_COMPONENT_TYPE]: script?.version,
          };
          await patch('/entries/components', null, {
            ...target,
            onEmpty: 'Keep',
            changes: Object.entries(presetComponents(data)).map(([componentType, payload]) => ({
              action: 'SET' as const,
              componentType,
              expectedVersion: versions[componentType] ?? null,
              ...payload,
            })),
          }).then(unwrap);
        }
        await refresh();
      }, refresh);
      return ok ? { ok } : { ok, partiallySaved };
    },
    [loadComponents, mutate, run, spaceId, uploadScript],
  );

  const deletePreset = useCallback(
    (entry: ScopeEntry): Promise<boolean> => {
      const refresh = () => refreshEntries(mutate, spaceId, entry.scopeId);
      return run(async () => {
        const components = {
          ...(await loadComponents(entry)),
          [ROLL_COMPONENT_TYPE]: entry.components[ROLL_COMPONENT_TYPE],
        };
        await post('/entries/batch', null, {
          spaceId,
          scopeId: entry.scopeId,
          messageId: null,
          operations: buildRemoveOperations(
            [{ id: entry.id, components }],
            [ROLL_COMPONENT_TYPE, SCRIPT_COMPONENT_TYPE],
          ),
        }).then(unwrap);
        await refresh();
      }, refresh);
    },
    [loadComponents, mutate, run, spaceId],
  );

  return { busy, error, createPreset, savePreset, deletePreset };
};
