import { readRollPayload, ROLL_COMPONENT_TYPE } from '@boluo/components/roll';
import { formatRollFormula, isPlainName, type Variables } from '@boluo/interpreter';
import { useQueryEntries } from '@boluo/hooks/useQueryEntries';
import CodeXml from '@boluo/icons/CodeXml';
import Save from '@boluo/icons/Save';
import TextCursorInput from '@boluo/icons/TextCursorInput';
import Trash from '@boluo/icons/Trash';
import Undo2 from '@boluo/icons/Undo2';
import { Button } from '@boluo/ui/Button';
import { CopyableCode } from '@boluo/ui/CopyableCode';
import { ErrorMessageBox } from '@boluo/ui/ErrorMessageBox';
import { Loading } from '@boluo/ui/Loading';
import { Field, FieldError, FieldStatus } from '@boluo/ui/Field';
import { SelectBox } from '@boluo/ui/SelectBox';
import { TextInput } from '@boluo/ui/TextInput';
import { type FC, type Ref, useImperativeHandle, useMemo, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import useSWRImmutable from 'swr/immutable';
import { scriptRunner } from '../../script-rolls/script-runs';
import {
  collectOtherScopeIdentifiers,
  entryAliasIssue,
  hasEntryKeyConflict,
} from '../../entries/metadata';
import type { ScopeEntry } from '../../entries/scope-entries';
import {
  addParam,
  blankPresetDraft,
  draftFromEntry,
  draftFromPreset,
  hasDraftChanged,
  isValidPresetKey,
  type PresetDraft,
  readPresetDraft,
  splitVariables,
  turnIntoScript,
} from '../../presets/draft';
import { presetCommand } from '../../presets/command';
import { readFormulaDraft } from '../../presets/formula-draft';
import { convertToScript, switchToScript } from '../../presets/convert-to-script';
import { usePresetMutation } from '../../presets/usePresetMutation';
import { DeleteConfirmBar } from '../entries/DeleteConfirmBar';
import { EntryAliasesField } from '../entries/EntryAliasesField';
import { Notice } from '../entries/Notice';
import { UnsavedChangesBar } from '../entries/UnsavedChangesBar';
import { PresetFormulaFields } from './PresetFormulaFields';
import { PresetParamsField } from './PresetParamsField';
import { PresetScriptFields } from './PresetScriptFields';
import { PresetTrialSection } from './PresetTrialSection';
import { TemplatePicker } from './TemplatePicker';

export interface PresetEditorHandle {
  requestExit: () => void;
}

export interface PresetEditorProps {
  spaceId: string;
  /** Null if the shared scope of the Space does not exist yet. */
  scopeId: string | null;
  existingEntryId: string | null;
  presets: readonly ScopeEntry[];
  variables: Variables;
  onExit: () => void;
  ref?: Ref<PresetEditorHandle>;
}

const EXAMPLE_NUMBERS = [5, 8, 3];

interface Session {
  draft: PresetDraft;
  initialDraft: PresetDraft;
  baseEntry: ScopeEntry | null;
}

const newSession = (draft: PresetDraft, baseEntry: ScopeEntry | null): Session => ({
  draft,
  initialDraft: draft,
  baseEntry,
});

const isSameVersion = (a: ScopeEntry, b: ScopeEntry): boolean =>
  a.metadataVersion === b.metadataVersion &&
  a.components[ROLL_COMPONENT_TYPE]?.version === b.components[ROLL_COMPONENT_TYPE]?.version;

const scriptAssetIdOf = (entry: ScopeEntry | null): string | null => {
  const data = readRollPayload(entry?.components[ROLL_COMPONENT_TYPE]);
  return data?.kind === 'script' ? data.scriptAssetId : null;
};

export const PresetEditor: FC<PresetEditorProps> = ({
  spaceId,
  scopeId,
  existingEntryId,
  presets,
  variables,
  onExit,
  ref,
}) => {
  const intl = useIntl();
  const live = useMemo(
    () => presets.find((preset) => preset.id === existingEntryId) ?? null,
    [existingEntryId, presets],
  );
  const { data: scopeEntries } = useQueryEntries(spaceId, scopeId ?? undefined);
  const { busy, error, createPreset, savePreset, deletePreset } = usePresetMutation({
    spaceId,
    scopeId,
  });
  const [edited, setEdited] = useState<Session | null>(null);
  const [pendingAlias, setPendingAlias] = useState('');
  const [aliasError, setAliasError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const scriptAssetId = scriptAssetIdOf(live);
  const sourceQuery = useSWRImmutable(
    scriptAssetId === null ? null : (['script-source', spaceId, scriptAssetId] as const),
    ([, spaceId, scriptAssetId]) => scriptRunner.loadSource({ spaceId, scriptAssetId }),
  );
  const savedSource = sourceQuery.data;

  const saved = useMemo((): Session | null => {
    if (existingEntryId === null) return newSession(blankPresetDraft(), null);
    if (live === null || (scriptAssetId !== null && savedSource === undefined)) return null;
    const draft = draftFromEntry(live, savedSource);
    return draft && newSession(draft, live);
  }, [existingEntryId, live, savedSource, scriptAssetId]);
  const session = edited ?? saved;
  const hasChanges =
    (edited !== null && hasDraftChanged(edited.draft, edited.initialDraft)) ||
    pendingAlias.trim() !== '';
  const isNew = existingEntryId === null;
  const isRemotelyDeleted = !isNew && live === null;
  const isOutdated =
    edited?.baseEntry != null && live !== null && !isSameVersion(edited.baseEntry, live);

  useImperativeHandle(
    ref,
    () => ({
      requestExit: () => {
        if (hasChanges) setLeaving(true);
        else onExit();
      },
    }),
    [hasChanges, onExit],
  );

  const update = (next: PresetDraft) => {
    if (session !== null) setEdited({ ...session, draft: next });
  };

  const discard = () => {
    setEdited(null);
    setPendingAlias('');
    setAliasError(null);
  };

  const otherIdentifiers = useMemo(
    () => collectOtherScopeIdentifiers(scopeEntries ?? presets, existingEntryId),
    [existingEntryId, presets, scopeEntries],
  );

  const deleteFooter = (preset: ScopeEntry) => (
    <DeleteConfirmBar
      busy={busy}
      onCancel={() => setConfirmingDelete(false)}
      onConfirm={() =>
        void deletePreset(preset).then((ok) => {
          setConfirmingDelete(false);
          if (ok) onExit();
        })
      }
    >
      <FormattedMessage
        defaultMessage='Delete "{name}" permanently?'
        values={{ name: preset.key }}
      />
    </DeleteConfirmBar>
  );
  const deleteButton = (
    <Button variant="danger" disabled={busy} onClick={() => setConfirmingDelete(true)}>
      <Trash className="h-4 w-4" />
      <FormattedMessage defaultMessage="Delete preset" />
    </Button>
  );
  const errorBox = error !== null && (
    <ErrorMessageBox>
      <span className="text-state-danger-text text-sm">{error}</span>
    </ErrorMessageBox>
  );

  const isSourceMissing = scriptAssetId !== null && savedSource === undefined;
  if (session === null && isSourceMissing && sourceQuery.error == null) {
    return (
      <div className="border-border-subtle min-h-0 flex-1 border-t px-5 py-4">
        <Loading />
      </div>
    );
  }

  if (session === null) {
    return (
      <div className="border-border-subtle flex min-h-0 flex-1 flex-col border-t">
        <div className="min-h-0 flex-1 space-y-4 px-5 py-4">
          {isSourceMissing ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>{intl.formatMessage({ defaultMessage: 'Failed to load the script' })}</span>
              <Button small onClick={() => void sourceQuery.mutate()}>
                <FormattedMessage defaultMessage="Retry" />
              </Button>
            </div>
          ) : (
            <Notice>
              {live === null ? (
                <FormattedMessage defaultMessage="This preset was deleted elsewhere." />
              ) : (
                <FormattedMessage defaultMessage="Refresh the page to edit this preset." />
              )}
            </Notice>
          )}
          {errorBox}
        </div>
        {live !== null &&
          (confirmingDelete ? (
            deleteFooter(live)
          ) : (
            <div className="border-border-subtle border-t px-5 py-2">{deleteButton}</div>
          ))}
      </div>
    );
  }

  const { draft } = session;
  const key = draft.key.trim();
  const keyValid = isValidPresetKey(key);
  const keyConflict =
    keyValid &&
    hasEntryKeyConflict({
      key,
      savedKey: isRemotelyDeleted ? undefined : session.baseEntry?.key,
      aliases: draft.aliases,
      otherIdentifiers,
    });
  const data = readPresetDraft(draft);
  const formula = readFormulaDraft(draft.formula);
  const isScript = draft.kind === 'script';
  const exampleArgs = draft.params.map(({ type }, index) =>
    isScript && type === 'dice' ? '1d6' : String(EXAMPLE_NUMBERS[index % EXAMPLE_NUMBERS.length]),
  );
  const exampleState = intl.formatMessage({
    defaultMessage: 'STR',
    description: 'Example name of a character state',
  });
  // Also shows that a value can be calculated from a state.
  const calculatedArgs = exampleArgs.map((arg, index) =>
    index > 0 ? arg : arg === '1d6' ? `(1d6+${exampleState})` : `(${exampleState}+1)`,
  );
  const exampleName = key === '' ? intl.formatMessage({ defaultMessage: 'Name' }) : key;
  const exampleCommands = [
    presetCommand(exampleName, exampleArgs).full,
    `{${[draft.aliases[0] ?? exampleName, ...calculatedArgs].join(' ')}}`,
  ];
  const paramNames = draft.params.map(({ name }) => name.trim()).filter(isPlainName);
  const converted = data?.kind === 'formula' ? convertToScript(intl, data) : null;
  const { unusedParams, states } =
    formula && !isScript ? splitVariables(formula, draft.params) : { unusedParams: [], states: [] };
  const canSave =
    !busy &&
    keyValid &&
    !keyConflict &&
    data !== null &&
    (isNew || isRemotelyDeleted || hasChanges);

  const addPendingAlias = (): string[] | null => {
    const alias = pendingAlias.trim();
    if (alias === '') return draft.aliases;
    const issue = entryAliasIssue(intl, {
      alias,
      key,
      aliases: draft.aliases,
      otherIdentifiers,
      isValid: isValidPresetKey,
      invalidMessage: intl.formatMessage({
        defaultMessage: 'Use letters, digits, and underscores, and nothing like d20.',
      }),
    });
    setAliasError(issue);
    if (issue !== null) return null;
    const aliases = [...draft.aliases, alias];
    update({ ...draft, aliases });
    setPendingAlias('');
    return aliases;
  };

  const handleSave = async () => {
    if (!canSave || data === null) return;
    const aliases = addPendingAlias();
    if (aliases === null) {
      setLeaving(false);
      return;
    }
    const { source } = draft.script;
    const isSourceSaved = source === session.initialDraft.script.source;
    const existingAssetId = isSourceSaved ? scriptAssetIdOf(session.baseEntry) : null;
    const values = {
      key,
      aliases,
      data: data.kind === 'script' ? { ...data, source, existingAssetId } : data,
    };
    if (session.baseEntry === null || isRemotelyDeleted) {
      if (await createPreset(values)) onExit();
      else setLeaving(false);
      return;
    }
    const result = await savePreset(session.baseEntry, values);
    if (result.ok) {
      onExit();
      return;
    }
    setLeaving(false);
    const { key: savedKey, aliases: savedAliases } = result.partiallySaved;
    setEdited({
      draft: { ...draft, aliases },
      initialDraft: { ...session.initialDraft, key: savedKey, aliases: savedAliases },
      baseEntry: result.partiallySaved,
    });
  };

  return (
    <div className="border-border-subtle flex min-h-0 flex-1 flex-col border-t">
      {leaving && (
        <UnsavedChangesBar
          busy={busy}
          canSave={canSave}
          onDiscard={onExit}
          onSave={() => void handleSave()}
        />
      )}
      <form
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          void handleSave();
        }}
      >
        <div className="min-h-0 flex-1 [scrollbar-gutter:stable] overflow-y-auto px-5 py-4">
          <div className="max-w-xl space-y-4">
            {isNew && (
              <TemplatePicker
                draft={draft}
                disabled={busy}
                takenNames={otherIdentifiers}
                onPick={update}
              />
            )}

            {isNew && (
              <fieldset className="grid gap-2 @sm:grid-cols-2" disabled={busy}>
                <legend className="sr-only">
                  <FormattedMessage defaultMessage="Kind of preset" />
                </legend>
                <SelectBox
                  title={
                    <span className="flex items-center gap-1.5">
                      <TextCursorInput className="text-text-secondary h-4 w-4 shrink-0" />
                      <FormattedMessage defaultMessage="Expression" />
                    </span>
                  }
                  description={<FormattedMessage defaultMessage="Build a roll with a form." />}
                  selected={!isScript}
                  onSelected={() => update({ ...draft, kind: 'formula' })}
                />
                <SelectBox
                  title={
                    <span className="flex items-center gap-1.5">
                      <CodeXml className="text-text-secondary h-4 w-4 shrink-0" />
                      <FormattedMessage defaultMessage="Script" />
                    </span>
                  }
                  description={<FormattedMessage defaultMessage="Write code for special rules." />}
                  selected={isScript}
                  onSelected={() => update(switchToScript(intl, draft))}
                />
              </fieldset>
            )}

            <Field
              label={<FormattedMessage defaultMessage="Name" />}
              invalid={(key !== '' && !keyValid) || keyConflict}
              hint={
                /* As high as the examples, so that an error does not move what is below. */
                <div className="min-h-13">
                  <FieldStatus>
                    {key !== '' && !keyValid ? (
                      <FieldError>
                        <FormattedMessage defaultMessage="Use letters, digits, and underscores, and nothing like d20." />
                      </FieldError>
                    ) : keyConflict ? (
                      <FieldError>
                        <FormattedMessage defaultMessage="This identifier is already in use." />
                      </FieldError>
                    ) : (
                      <div className="flex min-w-0 flex-col gap-1">
                        <FormattedMessage defaultMessage="Command" />
                        <div className="flex flex-wrap gap-x-1.5 gap-y-1">
                          {exampleCommands.map((code) =>
                            key === '' ? (
                              <code
                                key={code}
                                className="text-text-muted border-border-subtle rounded-sm border px-1.5 py-0.5 font-mono"
                              >
                                {code}
                              </code>
                            ) : (
                              <CopyableCode
                                key={code}
                                text={code}
                                className="px-1.5 py-0.5 font-mono"
                              />
                            ),
                          )}
                        </div>
                      </div>
                    )}
                  </FieldStatus>
                </div>
              }
            >
              {(control) => (
                <TextInput
                  {...control}
                  className="w-full"
                  autoComplete="off"
                  disabled={busy}
                  value={draft.key}
                  onChange={(event) => update({ ...draft, key: event.target.value })}
                />
              )}
            </Field>

            <EntryAliasesField
              aliases={draft.aliases}
              pendingAlias={pendingAlias}
              error={aliasError}
              disabled={busy}
              onChange={(aliases) => {
                update({ ...draft, aliases });
                setAliasError(null);
              }}
              onPendingAliasChange={(pendingAlias) => {
                setPendingAlias(pendingAlias);
                setAliasError(null);
              }}
              onCommit={addPendingAlias}
            />

            <PresetParamsField draft={draft} disabled={busy} onChange={update} />
            {isScript ? (
              <PresetScriptFields
                script={draft.script}
                disabled={busy}
                onChange={(script) => update({ ...draft, script })}
              />
            ) : (
              <>
                <PresetFormulaFields
                  formula={draft.formula}
                  params={paramNames}
                  unusedParams={unusedParams}
                  usedStates={states}
                  disabled={busy}
                  onChange={(formula) => update({ ...draft, formula })}
                  onAddParam={(name) => update(addParam(draft, name))}
                />
                <div>
                  <Button
                    small
                    disabled={busy || converted === null}
                    onClick={() => {
                      if (converted === null) return;
                      update(turnIntoScript(draft, converted.data, converted.source));
                    }}
                  >
                    <CodeXml className="h-3.5 w-3.5" />
                    <FormattedMessage defaultMessage="Turn into a script" />
                  </Button>
                </div>
              </>
            )}

            <PresetTrialSection
              key={draft.kind}
              name={key}
              data={data}
              source={draft.script.source}
              variables={variables}
            />
          </div>
        </div>

        <div className="shrink-0 space-y-2 px-5 not-empty:pb-2">
          {isRemotelyDeleted && (
            <Notice>
              <FormattedMessage defaultMessage="This preset was deleted elsewhere. Save to recreate it." />
            </Notice>
          )}
          {isOutdated && (
            <Notice>
              <FormattedMessage defaultMessage="This preset was updated elsewhere. Reset to load it." />
            </Notice>
          )}
          {errorBox}
        </div>

        {confirmingDelete && live !== null ? (
          deleteFooter(live)
        ) : (
          <div className="border-border-subtle bg-pane-bg flex min-h-13 shrink-0 flex-wrap items-center gap-2 border-t px-5 py-2">
            {live !== null && deleteButton}
            <div className="ml-auto flex items-center gap-2">
              {live !== null ? (
                <Button disabled={busy || !(hasChanges || isOutdated)} onClick={discard}>
                  <Undo2 className="h-4 w-4" />
                  <FormattedMessage defaultMessage="Reset" />
                </Button>
              ) : (
                <Button disabled={busy} onClick={onExit}>
                  <FormattedMessage defaultMessage="Cancel" />
                </Button>
              )}
              <Button type="submit" variant="primary" disabled={!canSave}>
                <Save className="h-4 w-4" />
                <FormattedMessage defaultMessage="Save" />
              </Button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
};
