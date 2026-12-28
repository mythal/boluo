import type { Character, EntryComponentMatch } from '@boluo/api';
import { type CounterData, readCounterPayload } from '@boluo/components/counter';
import { useQueryAppSettings } from '@boluo/hooks/useQueryAppSettings';
import { useQueryCharacter } from '@boluo/hooks/useQueryCharacter';
import { useQueryEntriesByComponent } from '@boluo/hooks/useQueryEntriesByComponent';
import { useQueryUser } from '@boluo/hooks/useQueryUser';
import PaperPlane from '@boluo/icons/PaperPlane';
import PictureInPicture2 from '@boluo/icons/PictureInPicture2';
import Users from '@boluo/icons/Users';
import { Button } from '@boluo/ui/Button';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { FloatingBox } from '@boluo/ui/FloatingBox';
import Icon from '@boluo/ui/Icon';
import { CharacterStateGrid, CounterStateRow } from '@boluo/ui/states/CounterStateRow';
import { UserCardContent } from '@boluo/ui/users/UserCard';
import { UserCardError } from '@boluo/ui/users/UserCardError';
import { UserCardLoading } from '@boluo/ui/users/UserCardLoading';
import { makeId } from '@boluo/utils/id';
import { useAtomValue, useSetAtom } from 'jotai';
import {
  use,
  useLayoutEffect,
  useMemo,
  useState,
  type ComponentProps,
  type FC,
  type ReactNode,
} from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { sortEntries } from '../../entries/metadata';
import { useCanEditCharacter } from '../../characters/permissions';
import { type ChannelAtoms, ChannelAtomsContext } from '../../hooks/useChannelAtoms';
import { useCanCompose } from '../../hooks/useCanCompose';
import { useChannelId } from '../../hooks/useChannelId';
import { useDefaultInGame } from '../../hooks/useDefaultInGame';
import { useMember } from '../../hooks/useMember';
import { useOpenPane } from '../../hooks/useOpenPane';
import { usePortrayableCharacters } from '../../hooks/usePortrayableCharacters';
import { saveDraftInWorker } from '../../state/compose-backup.worker-client';
import { hasBlockingComposeIssue } from '../../state/compose-issues';
import {
  CharacterPortrait,
  type CharacterPortraitSource,
} from '../pane-character/CharacterPortrait';
import { COUNTER_COMPONENT_TYPE } from '@boluo/components/counter';
import {
  buildNextCharacterStageAction,
  inspectComposeForCharacter,
  type StagedEntryOperation,
} from './hovercard-compose-st';
import { useSend } from './useSend';

const MAX_HOVER_STATES = 6;

interface Props {
  characterId: string;
  spaceId: string;
  userId: string;
  portraitId?: string | null;
  playerDetailsPosition: 'before' | 'after';
  onPinPosition: (pinned: boolean) => void;
  onClose: () => void;
}

const CharacterCardLoading: FC = () => (
  <FloatingBox className="p-3">
    <FormattedMessage defaultMessage="Loading character information..." />
  </FloatingBox>
);

const CharacterCardError: FC = () => (
  <FloatingBox className="p-3">
    <FormattedMessage defaultMessage="Failed to load character information." />
  </FloatingBox>
);

interface HoverCounter {
  entry: EntryComponentMatch;
  counter: CounterData;
}

const useHoverCounters = (spaceId: string, scopeId: string) => {
  const { data, mutate } = useQueryEntriesByComponent(spaceId, scopeId, COUNTER_COMPONENT_TYPE);
  const counters = useMemo(
    () =>
      sortEntries(data).flatMap((entry): HoverCounter[] => {
        const counter = readCounterPayload(entry.component);
        return counter == null ? [] : [{ entry, counter }];
      }),
    [data],
  );
  return { counters, mutate };
};

const HoverStatesLayout: FC<{
  counters: readonly HoverCounter[];
  rowProps: (item: HoverCounter) => Partial<ComponentProps<typeof CounterStateRow>>;
  onViewAll: () => void;
  onFocusWithinChange?: (isFocusWithin: boolean) => void;
  children: ReactNode;
}> = ({ counters, rowProps, onViewAll, onFocusWithinChange, children }) => (
  <div
    className="border-border-subtle mt-2.5 space-y-1.5 border-t pt-2"
    onFocus={() => onFocusWithinChange?.(true)}
    onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) onFocusWithinChange?.(false);
    }}
  >
    <CharacterStateGrid columns={1}>
      {counters.slice(0, MAX_HOVER_STATES).map((item) => (
        <CounterStateRow
          key={item.entry.id}
          entryKey={item.entry.key}
          displayName={item.entry.displayName}
          aliases={item.entry.aliases}
          value={item.counter.value}
          min={item.counter.min}
          max={item.counter.max}
          {...rowProps(item)}
        />
      ))}
    </CharacterStateGrid>
    {children}
    {counters.length > MAX_HOVER_STATES && (
      <ButtonInline className="w-full" onClick={onViewAll}>
        <FormattedMessage defaultMessage="View all ({count})" values={{ count: counters.length }} />
      </ButtonInline>
    )}
  </div>
);

const EditableCharacterHoverStates: FC<{
  spaceId: string;
  character: Character;
  channelAtoms: ChannelAtoms;
  channelCharacterId: string | null;
  onPinPosition: (pinned: boolean) => void;
  onViewAll: () => void;
}> = ({ spaceId, character, channelAtoms, channelCharacterId, onPinPosition, onViewAll }) => {
  const channelId = useChannelId();
  const send = useSend();
  const defaultInGame = useDefaultInGame();
  const { characters: portrayableCharacters } = usePortrayableCharacters(spaceId);
  const composeState = useAtomValue(channelAtoms.composeAtom);
  const composeDispatch = useSetAtom(channelAtoms.composeAtom);
  const setStashToastId = useSetAtom(channelAtoms.composeStashToastIdAtom);
  const isSending = useAtomValue(channelAtoms.sendingAtom);
  const composeIssues = useAtomValue(channelAtoms.composeIssuesAtom);
  const { counters, mutate: mutateCounters } = useHoverCounters(spaceId, character.scopeId);
  const [pendingSentOps, setPendingSentOps] = useState<ReadonlyMap<
    string,
    StagedEntryOperation
  > | null>(null);
  const [isFocusWithin, setIsFocusWithin] = useState(false);

  const entries = useMemo(() => counters.map(({ entry }) => entry), [counters]);
  const characters = useMemo(
    () =>
      portrayableCharacters?.some((item) => item.id === character.id)
        ? portrayableCharacters
        : [...(portrayableCharacters ?? []), character],
    [character, portrayableCharacters],
  );
  const inspection = useMemo(
    () =>
      inspectComposeForCharacter({
        compose: composeState,
        character,
        channelCharacterId,
        defaultInGame,
        characters,
        entries,
      }),
    [channelCharacterId, character, characters, composeState, defaultInGame, entries],
  );

  const submitting = isSending || pendingSentOps != null;
  const showActions = inspection.kind === 'matched-update' || pendingSentOps != null;
  const isAdjusting = isFocusWithin || showActions;

  useLayoutEffect(() => {
    if (!isAdjusting) return;
    onPinPosition(true);
    return () => onPinPosition(false);
  }, [isAdjusting, onPinPosition]);

  if (counters.length === 0) return null;

  const handleChangeValue = (
    entryId: string,
    nextValue: number,
    meta: { isDelta: boolean; delta: number },
  ) => {
    const plan = buildNextCharacterStageAction({
      inspection,
      character,
      channelCharacterId,
      defaultInGame,
      entries,
      entryId,
      nextValue,
      isDelta: meta.isDelta,
    });
    // Pin before dispatching: the preview it updates can move the name in the same commit.
    onPinPosition(true);
    composeDispatch({ type: 'stageStateCommand', payload: plan });
    if (plan.stashDraft) {
      if (composeState.edit == null && composeState.source.trim() !== '') {
        saveDraftInWorker(channelId, composeState.previewId, composeState.source);
      }
      setStashToastId(makeId());
    }
  };

  const handleCancel = () => {
    composeDispatch({
      type: 'stageStateCommand',
      payload: { source: '', stashDraft: false, ensureEmptyRestore: false },
    });
    setStashToastId(null);
    setIsFocusWithin(false);
  };

  const handleSubmit = async () => {
    if (submitting || hasBlockingComposeIssue(composeIssues)) return;
    setPendingSentOps(inspection.stagedByEntryId);
    setIsFocusWithin(false);
    try {
      await send();
      await mutateCounters();
    } finally {
      setPendingSentOps(null);
    }
  };

  return (
    <HoverStatesLayout
      counters={counters}
      onViewAll={onViewAll}
      onFocusWithinChange={setIsFocusWithin}
      rowProps={({ entry, counter }) => {
        const stagedOp = (pendingSentOps ?? inspection.stagedByEntryId).get(entry.id);
        return {
          value: stagedOp?.nextValue ?? counter.value,
          max: (stagedOp?.mode === 'set' ? stagedOp.max : undefined) ?? counter.max,
          dirty: pendingSentOps == null && stagedOp != null,
          disabled: submitting,
          onChangeValue: (nextValue, meta) => handleChangeValue(entry.id, nextValue, meta),
        };
      }}
    >
      {showActions ? (
        <div className="flex h-6 items-center justify-end gap-1.5">
          <ButtonInline small className="px-2" disabled={submitting} onClick={handleCancel}>
            <FormattedMessage defaultMessage="Cancel" />
          </ButtonInline>
          <ButtonInline
            variant="primary"
            small
            className="gap-1 px-2.5"
            disabled={submitting || hasBlockingComposeIssue(composeIssues)}
            onClick={() => void handleSubmit()}
          >
            <PaperPlane className="h-3 w-3" />
            {submitting ? (
              <FormattedMessage defaultMessage="Sending…" />
            ) : (
              <FormattedMessage defaultMessage="Send" />
            )}
          </ButtonInline>
        </div>
      ) : (
        <div className="text-text-muted flex h-6 items-center text-[11px]">
          <FormattedMessage defaultMessage="Edit to draft a command" />
        </div>
      )}
    </HoverStatesLayout>
  );
};

const ReadOnlyCharacterHoverStates: FC<{
  spaceId: string;
  character: Character;
  onViewAll: () => void;
}> = ({ spaceId, character, onViewAll }) => {
  const { counters } = useHoverCounters(spaceId, character.scopeId);

  if (counters.length === 0) return null;

  return (
    <HoverStatesLayout
      counters={counters}
      onViewAll={onViewAll}
      rowProps={() => ({ readOnly: true })}
    >
      <div className="text-text-muted text-[11px]">
        <FormattedMessage defaultMessage="Read-only" />
      </div>
    </HoverStatesLayout>
  );
};

const CharacterHoverStates: FC<{
  spaceId: string;
  character: Character;
  onPinPosition: (pinned: boolean) => void;
  onViewAll: () => void;
}> = ({ spaceId, character, onPinPosition, onViewAll }) => {
  const canEditCharacter = useCanEditCharacter(character) && character.archivedAt == null;
  const channelAtoms = use(ChannelAtomsContext);
  const myMember = useMember();
  const canCompose = useCanCompose();

  if (canEditCharacter && canCompose && channelAtoms != null && myMember != null) {
    return (
      <EditableCharacterHoverStates
        spaceId={spaceId}
        character={character}
        channelAtoms={channelAtoms}
        channelCharacterId={myMember.channel.characterId}
        onPinPosition={onPinPosition}
        onViewAll={onViewAll}
      />
    );
  }
  return (
    <ReadOnlyCharacterHoverStates spaceId={spaceId} character={character} onViewAll={onViewAll} />
  );
};

export const NameCharacterPanel: FC<Props> = ({
  characterId,
  spaceId,
  userId,
  portraitId,
  playerDetailsPosition,
  onPinPosition,
  onClose,
}) => {
  const intl = useIntl();
  const openPane = useOpenPane();
  const [showPlayer, setShowPlayer] = useState(false);
  const {
    data: character,
    isLoading: isCharacterLoading,
    error: characterError,
  } = useQueryCharacter(spaceId, characterId);
  const { data: user, isLoading: isUserLoading, error: userError } = useQueryUser(userId);
  const { data: appSettings } = useQueryAppSettings();

  if (isCharacterLoading) return <CharacterCardLoading />;
  if (characterError || character == null) return <CharacterCardError />;
  if (isUserLoading) return <UserCardLoading />;
  if (userError || user == null) return <UserCardError />;

  const portraitSource: CharacterPortraitSource | null =
    portraitId == null ? null : { type: 'ASSET', assetId: portraitId };
  const playerDetails = showPlayer ? (
    <div
      className={
        playerDetailsPosition === 'before'
          ? 'border-border-subtle mb-3 border-b pb-3'
          : 'border-border-subtle mt-3 border-t pt-3'
      }
    >
      <UserCardContent user={user} mediaUrls={appSettings} />
    </div>
  ) : null;

  const openCharacterPane = (placement: 'auto' | 'floating') => {
    openPane({ type: 'CHARACTER', spaceId, characterId: character.id }, placement);
    onClose();
  };
  const openFloatLabel = intl.formatMessage({ defaultMessage: 'Open in floating window' });

  return (
    <FloatingBox className="w-72 p-3">
      {playerDetailsPosition === 'before' && playerDetails}
      <div className="flex gap-3">
        {portraitSource != null && (
          <CharacterPortrait
            spaceId={spaceId}
            characterName={character.name}
            source={portraitSource}
            size="card"
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 pt-0.5 font-bold">{character.name}</div>
            <Button
              small
              aria-label={openFloatLabel}
              title={openFloatLabel}
              onClick={() => openCharacterPane('floating')}
              className="shrink-0 px-2"
            >
              <PictureInPicture2 />
            </Button>
          </div>
          {character.description !== '' ? (
            <div className="text-text-secondary max-h-24 overflow-y-auto text-xs leading-relaxed whitespace-pre-line">
              {character.description}
            </div>
          ) : (
            <div className="text-text-muted text-xs">
              <FormattedMessage defaultMessage="No description yet." />
            </div>
          )}
          <div className="text-text-muted mt-auto flex items-center gap-1 text-xs">
            <FormattedMessage defaultMessage="Played by" />
            <ButtonInline
              aria-expanded={showPlayer}
              aria-pressed={showPlayer}
              onClick={() => setShowPlayer((show) => !show)}
            >
              <Icon icon={Users} />
              <span className="ml-1">{user.nickname}</span>
            </ButtonInline>
          </div>
        </div>
      </div>
      <CharacterHoverStates
        onPinPosition={onPinPosition}
        spaceId={spaceId}
        character={character}
        onViewAll={() => openCharacterPane('auto')}
      />
      {playerDetailsPosition === 'after' && playerDetails}
    </FloatingBox>
  );
};
