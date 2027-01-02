import type { Character } from '@boluo/api';
import { useQueryAsset } from '@boluo/hooks/useQueryAsset';
import { useQueryCharacters } from '@boluo/hooks/useQueryCharacters';
import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import { useQueryEntriesByComponent } from '@boluo/hooks/useQueryEntriesByComponent';
import { useMySpaceMember } from '@boluo/hooks/useQueryMySpaceMember';
import { useQuerySpaceMembers } from '@boluo/hooks/useQuerySpaceMembers';
import Archive from '@boluo/icons/Archive';
import HatGlasses from '@boluo/icons/HatGlasses';
import Plus from '@boluo/icons/Plus';
import User from '@boluo/icons/User';
import Users from '@boluo/icons/Users';
import type { ResolvedTheme } from '@boluo/types';
import { Badge } from '@boluo/ui/Badge';
import { Button } from '@boluo/ui/Button';
import { Disclosure } from '@boluo/ui/Disclosure';
import { Failed } from '@boluo/ui/Failed';
import Icon from '@boluo/ui/Icon';
import { Loading } from '@boluo/ui/Loading';
import { TextInput } from '@boluo/ui/TextInput';
import { getNameColorPresentation, nameContrastPlateClassName } from '@boluo/ui/chat/NameBox';
import clsx from 'clsx';
import { useAtomValue, useStore } from 'jotai';
import { type FC, type ReactNode, useMemo, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useCharacterDisplayColor } from '../../hooks/useCharacterDisplayColor';
import { useCheckCurrentSpace } from '../../hooks/useCheckCurrentSpace';
import { useHasBeenOnScreen } from '../../hooks/useHasBeenOnScreen';
import { useOpenPane } from '../../hooks/useOpenPane';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { isPaneAtSlot } from '../../state/panes';
import { openPanesAtom, paneWorkspaceAtom } from '../../state/view.atoms';
import { usePaneSlotContext } from '../../state/view.context';
import { AccessSummary } from '../access/AccessFields';
import { CardCoverImage } from '../CardCoverImage';
import {
  parsePortraitComponent,
  PORTRAIT_COMPONENT_TYPE,
  sortPortraitEntries,
} from '../pane-character/portrait';
import { IMMUTABLE_QUERY_CONFIG } from '../pane/queryConfig';
import { PaneBox } from '../PaneBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { groupDirectoryCharacters } from './characterList';
import { CreateCharacterForm } from './CreateCharacterForm';

type SectionKey = 'mine' | 'others' | 'archived';

interface Props {
  spaceId: string;
}

const RARELY_REFRESHED_QUERY_CONFIG = {
  dedupingInterval: 10 * 60_000,
  revalidateOnFocus: false,
  refreshInterval: 0,
};

const CharacterDirectoryItem: FC<{
  character: Character;
  spaceId: string;
  accentColor: string | undefined;
  resolvedTheme: ResolvedTheme;
  ownerName: string | undefined;
  active: boolean;
  onSelect: () => void;
}> = ({ character, spaceId, accentColor, resolvedTheme, ownerName, active, onSelect }) => {
  const [ref, hasBeenOnScreen] = useHasBeenOnScreen();
  const { data: portraitEntries } = useQueryEntriesByComponent(
    hasBeenOnScreen ? spaceId : undefined,
    character.scopeId,
    PORTRAIT_COMPONENT_TYPE,
    RARELY_REFRESHED_QUERY_CONFIG,
  );
  const portraitAssetId = parsePortraitComponent(
    sortPortraitEntries(portraitEntries)[0]?.component,
  )?.assetId;
  const { data: portraitAsset } = useQueryAsset(spaceId, portraitAssetId, IMMUTABLE_QUERY_CONFIG);
  const coverMediaId = portraitAsset?.mediaId ?? null;
  const isArchived = character.archivedAt != null;
  const colorPresentation =
    accentColor == null
      ? null
      : getNameColorPresentation(accentColor, resolvedTheme, { type: 'pane' });

  return (
    <button
      ref={ref}
      type="button"
      aria-pressed={active}
      onClick={onSelect}
      className={clsx(
        'group relative flex w-full cursor-pointer flex-col gap-2 overflow-hidden rounded border px-3 py-2.5 text-left transition-colors',
        active
          ? 'bg-surface-interactive-active border-border-strong'
          : 'bg-surface-default border-border-default hover:bg-surface-interactive-hover',
      )}
    >
      {coverMediaId != null && <CardCoverImage mediaId={coverMediaId} muted={isArchived} />}
      <div className="relative flex w-full items-center gap-1.5">
        <span
          className={clsx(
            'min-w-0 truncate text-sm font-semibold',
            colorPresentation?.useContrastPlate && [
              nameContrastPlateClassName,
              'rounded-xs px-1.5 py-0.5',
            ],
            isArchived && 'opacity-70',
          )}
          style={colorPresentation == null ? undefined : { color: colorPresentation.color }}
          title={character.name}
        >
          {character.name}
        </span>
        <span
          className={clsx(
            'max-w-32 min-w-0 truncate text-xs',
            coverMediaId != null ? 'text-text-primary/70' : 'text-text-muted',
          )}
          title={`@${character.key}`}
        >
          @{character.key}
        </span>
        {isArchived && (
          <Badge className="ml-auto shrink-0" icon={<Icon icon={Archive} />}>
            <FormattedMessage defaultMessage="Archived" />
          </Badge>
        )}
        {active && (
          <span
            aria-hidden
            className={clsx(
              'bg-action-toggle-indicator-on shadow-action-toggle-indicator-on/20 inline-block h-2 w-2 shrink-0 rounded-full shadow-[0_0_0_1px]',
              !isArchived && 'ml-auto',
            )}
          />
        )}
      </div>
      <div className="relative mt-auto flex w-full flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
        <AccessSummary
          spaceId={spaceId}
          accessPolicy={character.accessPolicy}
          accessChannelId={character.accessChannelId}
        />
        {ownerName != null && (
          <span className="text-text-muted truncate">
            <FormattedMessage defaultMessage="Created by {name}" values={{ name: ownerName }} />
          </span>
        )}
      </div>
    </button>
  );
};

export const PaneCharacters: FC<Props> = ({ spaceId }) => {
  const intl = useIntl();
  const store = useStore();
  const { slot } = usePaneSlotContext();
  const openPane = useOpenPane();
  const openPanes = useAtomValue(openPanesAtom);
  const checkCurrentSpace = useCheckCurrentSpace(spaceId);
  const { data: currentUser } = useQueryCurrentUser();
  const { data: mySpaceMember, error: mySpaceMemberError } = useMySpaceMember(spaceId);
  const { data: spaceMembers } = useQuerySpaceMembers(spaceId);
  const isSpaceMember = currentUser != null && mySpaceMember != null;

  const {
    data: spaceCharacters,
    error: spaceError,
    isLoading: spaceLoading,
  } = useQueryCharacters({
    spaceId,
    includeArchived: true,
    portrayableOnly: false,
  });
  const {
    data: portrayableCharacters,
    error: portrayableError,
    isLoading: portrayableLoading,
  } = useQueryCharacters({
    spaceId: isSpaceMember ? spaceId : undefined,
    includeArchived: true,
    portrayableOnly: true,
  });

  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [browseOpenOverrides, setBrowseOpenOverrides] = useState<
    Partial<Record<SectionKey, boolean>>
  >({});
  const [searchCollapsed, setSearchCollapsed] = useState<Partial<Record<SectionKey, boolean>>>({});

  const updateQuery = (nextQuery: string) => {
    setQuery(nextQuery);
    setSearchCollapsed({});
  };

  const resolvedTheme = useResolvedTheme();
  const getCharacterColor = useCharacterDisplayColor();
  const isCharacterPaneOpen = (characterId: string): boolean =>
    openPanes.some(
      (pane) =>
        pane.type === 'CHARACTER' && pane.spaceId === spaceId && pane.characterId === characterId,
    );
  const toggleCharacterDetails = (characterId: string) => {
    openPane({ type: 'CHARACTER', spaceId, characterId }, 'auto', { toggle: true });
  };

  const isSearching = query.trim() !== '';
  const groups = useMemo(
    () =>
      groupDirectoryCharacters({
        spaceCharacters: spaceCharacters ?? [],
        portrayableCharacters: portrayableCharacters ?? [],
        currentUserId: currentUser?.id,
        query,
      }),
    [currentUser?.id, portrayableCharacters, query, spaceCharacters],
  );

  const totalVisibleCount = groups.mine.length + groups.others.length + groups.archived.length;
  const isWaitingForMember =
    currentUser != null && mySpaceMember === undefined && mySpaceMemberError == null;
  const isLoading =
    (spaceLoading && spaceCharacters == null) ||
    isWaitingForMember ||
    (isSpaceMember && portrayableLoading && portrayableCharacters == null);
  const loadError =
    spaceError ??
    (isSpaceMember ? portrayableError : undefined) ??
    (currentUser != null ? mySpaceMemberError : undefined);

  const defaultBrowseOpen: Record<SectionKey, boolean> = {
    mine: true,
    others: true,
    archived: groups.mine.length === 0 && groups.others.length === 0,
  };

  const isSectionOpen = (section: SectionKey): boolean =>
    isSearching
      ? !searchCollapsed[section]
      : (browseOpenOverrides[section] ?? defaultBrowseOpen[section]);

  const toggleSection = (section: SectionKey) => {
    if (isSearching) {
      setSearchCollapsed((prev) => ({ ...prev, [section]: !prev[section] }));
      return;
    }
    setBrowseOpenOverrides((prev) => ({
      ...prev,
      [section]: !(prev[section] ?? defaultBrowseOpen[section]),
    }));
  };

  const handleCreated = (character: Character) => {
    setCreating(false);
    setBrowseOpenOverrides((prev) => ({ ...prev, mine: true }));
    updateQuery('');
    if (!checkCurrentSpace()) return;
    if (
      !isPaneAtSlot(store.get(paneWorkspaceAtom), slot, {
        type: 'CHARACTERS',
        spaceId,
      })
    ) {
      return;
    }
    toggleCharacterDetails(character.id);
  };

  const renderCharacterList = (characters: readonly Character[]) =>
    characters.map((character) => {
      const ownerMember = character.ownerId == null ? undefined : spaceMembers?.[character.ownerId];
      const accentColor = getCharacterColor(character, ownerMember?.user);
      return (
        <CharacterDirectoryItem
          key={character.id}
          character={character}
          spaceId={spaceId}
          accentColor={accentColor}
          resolvedTheme={resolvedTheme}
          ownerName={ownerMember?.user.nickname}
          active={isCharacterPaneOpen(character.id)}
          onSelect={() => toggleCharacterDetails(character.id)}
        />
      );
    });

  const sections: Array<{
    key: SectionKey;
    label: ReactNode;
    icon: ReactNode;
    characters: readonly Character[];
  }> = [
    {
      key: 'mine',
      label: <FormattedMessage defaultMessage="Mine" />,
      icon: <Icon icon={User} className="text-text-muted" />,
      characters: groups.mine,
    },
    {
      key: 'others',
      label: <FormattedMessage defaultMessage="Others" />,
      icon: <Icon icon={Users} className="text-text-muted" />,
      characters: groups.others,
    },
    {
      key: 'archived',
      label: <FormattedMessage defaultMessage="Archived" />,
      icon: <Icon icon={Archive} className="text-text-muted" />,
      characters: groups.archived,
    },
  ];
  const visibleSections = sections.filter((section) => section.characters.length > 0);

  return (
    <PaneBox
      header={
        <PaneHeaderBox icon={<HatGlasses />}>
          <FormattedMessage defaultMessage="Characters" />
        </PaneHeaderBox>
      }
    >
      <div className="p-pane flex flex-col gap-4">
        {isSpaceMember &&
          (creating ? (
            <CreateCharacterForm
              spaceId={spaceId}
              onCreated={handleCreated}
              onCancel={() => setCreating(false)}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <Button small onClick={() => setCreating(true)}>
                <Plus />
                <FormattedMessage defaultMessage="New character" />
              </Button>
            </div>
          ))}

        <TextInput
          small
          value={query}
          onChange={(event) => updateQuery(event.target.value)}
          placeholder={intl.formatMessage({ defaultMessage: 'Search by name or character key…' })}
          className="w-full"
        />

        {isLoading ? (
          <Loading />
        ) : (
          <>
            {loadError != null && (
              <Failed
                code={loadError.code}
                title={<FormattedMessage defaultMessage="Characters could not be loaded." />}
              />
            )}

            {totalVisibleCount === 0 ? (
              loadError == null && (
                <div className="text-text-muted py-6 text-center text-sm">
                  {isSearching ? (
                    <FormattedMessage defaultMessage="No matching characters." />
                  ) : (
                    <FormattedMessage defaultMessage="No characters yet." />
                  )}
                </div>
              )
            ) : (
              <div className="flex flex-col gap-5">
                {visibleSections.map((section) => (
                  <Disclosure
                    key={section.key}
                    variant="section"
                    label={section.label}
                    icon={section.icon}
                    open={isSectionOpen(section.key)}
                    onToggle={() => toggleSection(section.key)}
                  >
                    <div className="card-columns grid gap-2">
                      {renderCharacterList(section.characters)}
                    </div>
                  </Disclosure>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </PaneBox>
  );
};

export default PaneCharacters;
