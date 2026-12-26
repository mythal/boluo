import type { Character } from '@boluo/api';
import { COUNTER_COMPONENT_TYPE } from '@boluo/components/counter';
import { useQueryEntriesByComponent } from '@boluo/hooks/useQueryEntriesByComponent';
import ChevronLeft from '@boluo/icons/ChevronLeft';
import Dice from '@boluo/icons/Dice';
import Plus from '@boluo/icons/Plus';
import { Button } from '@boluo/ui/Button';
import { link } from '@boluo/ui/classes';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { Failed } from '@boluo/ui/Failed';
import { Loading } from '@boluo/ui/Loading';
import { type FC, useMemo, useRef, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { useCanEditCharacter } from '../../characters/permissions';
import { buildVariableEnv } from '../../counters/operations';
import { sortEntries } from '../../entries/metadata';
import { entriesFromMatches } from '../../entries/scope-entries';
import { usePresetEntries } from '../../entries/useScopeEntries';
import { useOpenPane } from '../../hooks/useOpenPane';
import { usePortrayableCharacters } from '../../hooks/usePortrayableCharacters';
import { useSpaceScopeAccess } from '../../scopes/access';
import { blockingError } from '../../scopes/queryError';
import { PaneBox } from '../PaneBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { LazyPresetEditor } from '../presets/LazyPresetEditor';
import type { PresetEditorHandle } from '../presets/PresetEditor';
import { PresetList } from '../presets/PresetList';
import { PresetOwnerSelect } from './PresetOwnerSelect';

const PaneDicePresets: FC<{ spaceId: string }> = ({ spaceId }) => {
  const openPane = useOpenPane();
  const accessState = useSpaceScopeAccess(spaceId);
  const access = accessState.status === 'ready' ? accessState.access : null;
  const charactersQuery = usePortrayableCharacters(spaceId);
  const [chosenCharacter, setChosenCharacter] = useState<Character | null>(null);
  const character =
    chosenCharacter &&
    (charactersQuery.characters?.find(({ id }) => id === chosenCharacter.id) ?? chosenCharacter);
  const scopeId = character === null ? (access?.sharedScopeId ?? null) : character.scopeId;
  const query = usePresetEntries(spaceId, scopeId ?? undefined);
  const presets = useMemo(() => sortEntries(query.data), [query.data]);
  const { data: counterEntries } = useQueryEntriesByComponent(
    spaceId,
    character?.scopeId,
    COUNTER_COMPONENT_TYPE,
  );
  const variables = useMemo(
    () => buildVariableEnv(entriesFromMatches(counterEntries ?? [])),
    [counterEntries],
  );
  const canEditCharacter = useCanEditCharacter(character ?? undefined);
  const [editing, setEditing] = useState<{ existingEntryId: string | null } | null>(null);
  const editorRef = useRef<PresetEditorHandle | null>(null);
  const canEditSpace =
    access !== null &&
    (access.sharedScopeId === null
      ? access.createTargets.includes('shared')
      : access.canEditScope(access.sharedScopeId));
  const canEdit = character === null ? canEditSpace : canEditCharacter;
  const error =
    character === null && accessState.status === 'error' ? accessState.error : blockingError(query);
  const loading =
    charactersQuery.isLoading ||
    (character === null && access === null) ||
    (scopeId !== null && query.data == null);

  return (
    <PaneBox
      scroll={editing === null ? 'pane' : 'children'}
      header={
        <PaneHeaderBox
          icon={<Dice />}
          subheader={
            editing !== null && (
              <div className="flex items-center gap-2.5 px-3 pt-0.5 pb-1">
                <ButtonInline
                  small
                  className="shrink-0 gap-1"
                  onClick={() => {
                    // Null while the editor loads.
                    if (editorRef.current) editorRef.current.requestExit();
                    else setEditing(null);
                  }}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <FormattedMessage defaultMessage="All presets" />
                </ButtonInline>
                <h2 className="text-text-primary min-w-0 truncate text-sm font-bold">
                  {editing.existingEntryId === null ? (
                    <FormattedMessage defaultMessage="New preset" />
                  ) : (
                    <FormattedMessage defaultMessage="Edit preset" />
                  )}
                  {character !== null && ` · ${character.name}`}
                </h2>
              </div>
            )
          }
        >
          <FormattedMessage defaultMessage="Dice presets" />
        </PaneHeaderBox>
      }
    >
      {editing !== null ? (
        <div className="pt-pane-header-fade flex h-full min-h-0 flex-col">
          <LazyPresetEditor
            ref={editorRef}
            spaceId={spaceId}
            scopeId={scopeId}
            existingEntryId={editing.existingEntryId}
            presets={presets}
            variables={variables}
            onExit={() => setEditing(null)}
          />
        </div>
      ) : (
        <div className="p-pane flex max-w-md flex-col gap-4">
          <p className="text-text-secondary text-sm">
            <FormattedMessage defaultMessage="Dice presets shared by everyone in this space. You can also give a character its own presets, which come first." />
          </p>
          {!charactersQuery.isLoading && (
            <div className="space-y-1.5">
              <div className="flex gap-2">
                <PresetOwnerSelect
                  characters={charactersQuery.activeCharacters ?? []}
                  character={character}
                  onChange={setChosenCharacter}
                />
                {canEdit && error === null && (
                  <Button
                    small
                    className="shrink-0"
                    disabled={loading}
                    onClick={() => setEditing({ existingEntryId: null })}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <FormattedMessage defaultMessage="New preset" />
                  </Button>
                )}
              </div>
              {character !== null && (
                <p className="text-text-muted text-xs wrap-anywhere">
                  <FormattedMessage
                    defaultMessage="View character card for {characterName}"
                    values={{
                      characterName: (
                        <button
                          type="button"
                          className={`${link} cursor-pointer`}
                          onClick={() =>
                            openPane({ type: 'CHARACTER', spaceId, characterId: character.id })
                          }
                        >
                          {character.name}
                        </button>
                      ),
                    }}
                  />
                </p>
              )}
            </div>
          )}
          {error !== null ? (
            <Failed
              code={error.code}
              title={<FormattedMessage defaultMessage="Dice presets could not be loaded." />}
            />
          ) : loading ? (
            <Loading />
          ) : presets.length === 0 ? (
            <div className="text-text-muted py-6 text-center text-sm">
              <FormattedMessage defaultMessage="No presets yet." />
            </div>
          ) : (
            <PresetList
              presets={presets}
              onSelect={canEdit ? (existingEntryId) => setEditing({ existingEntryId }) : undefined}
            />
          )}
        </div>
      )}
    </PaneBox>
  );
};

export default PaneDicePresets;
