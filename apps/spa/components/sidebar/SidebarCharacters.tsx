import type { Character, User } from '@boluo/api';
import { useMySpaceMember } from '@boluo/hooks/useQueryMySpaceMember';
import ChevronDown from '@boluo/icons/ChevronDown';
import ChevronRight from '@boluo/icons/ChevronRight';
import Plus from '@boluo/icons/Plus';
import { classifyLightOrDark } from '@boluo/theme';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import Icon from '@boluo/ui/Icon';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { atomWithStorage } from 'jotai/utils';
import { type FC, type ReactNode, useMemo, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { resolveCharacterDisplayColor } from '../../characters/color';
import { useCheckCurrentSpace } from '../../hooks/useCheckCurrentSpace';
import { usePaneLimit } from '../../hooks/useMaxPane';
import { usePaneToggle } from '../../hooks/usePaneToggle';
import { usePortrayableCharacters } from '../../hooks/usePortrayableCharacters';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { focusPaneAtom, panesAtom } from '../../state/view.atoms';
import { findPaneLocation, hasOpenPane, listOpenPaneData } from '../../state/panes';
import { selectSidebarCharacters } from '../pane-characters/characterList';
import { QuickCreateCharacterForm } from '../pane-characters/QuickCreateCharacterForm';
import { SidebarItem } from './SidebarItem';

export const isSidebarCharactersFoldedAtom = atomWithStorage('isSidebarCharactersFolded:v0', true);

interface Props {
  spaceId: string;
  currentUser: User | null | undefined;
}

export const SidebarCharacters: FC<Props> = ({ spaceId, currentUser }) => {
  const intl = useIntl();
  const { data: mySpaceMember } = useMySpaceMember(spaceId);
  const canQuery = currentUser != null && mySpaceMember != null;
  const { characters } = usePortrayableCharacters(canQuery ? spaceId : undefined);
  const [folded, setFolded] = useAtom(isSidebarCharactersFoldedAtom);
  const [creating, setCreating] = useState(false);
  const panes = useAtomValue(panesAtom);
  const setFocusPane = useSetAtom(focusPaneAtom);
  const checkCurrentSpace = useCheckCurrentSpace(spaceId);
  const togglePane = usePaneToggle();
  const maxPane = usePaneLimit();
  const canToggle = maxPane > 1;
  const lightOrDark = classifyLightOrDark(useResolvedTheme());

  const selection = useMemo(
    () => (characters == null ? null : selectSidebarCharacters(characters, currentUser?.id)),
    [characters, currentUser?.id],
  );

  const openCharacterIds = useMemo(() => {
    const ids = new Set<string>();
    for (const pane of listOpenPaneData(panes)) {
      if (pane.type === 'CHARACTER' && pane.spaceId === spaceId) {
        ids.add(pane.characterId);
      }
    }
    return ids;
  }, [panes, spaceId]);

  const isDirectoryOpen = useMemo(
    () => hasOpenPane(panes, { type: 'CHARACTERS', spaceId }),
    [panes, spaceId],
  );

  if (
    !canQuery ||
    selection == null ||
    (selection.totalActiveCount === 0 && selection.archivedCount === 0)
  ) {
    return null;
  }

  const handleCreated = (character: Character) => {
    setCreating(false);
    if (!checkCurrentSpace()) return;
    togglePane({ type: 'CHARACTER', spaceId, characterId: character.id });
  };

  const openDirectory = () => {
    const target = { type: 'CHARACTERS' as const, spaceId };
    const existing = findPaneLocation(panes.slice(0, maxPane), target);
    if (existing != null) {
      setFocusPane(existing);
      return;
    }
    togglePane(target);
  };

  let footerLabel: ReactNode = null;
  if (selection.totalActiveCount > selection.visibleActive.length) {
    footerLabel = (
      <FormattedMessage
        defaultMessage="View all {count} characters…"
        values={{ count: selection.totalActiveCount }}
      />
    );
  } else if (selection.totalActiveCount === 0 && selection.archivedCount > 0) {
    footerLabel = (
      <FormattedMessage
        defaultMessage="View archived ({count})…"
        values={{ count: selection.archivedCount }}
      />
    );
  }

  return (
    <div className="mt-2 pb-2">
      <div className="border-sidebar-border mx-4 border-t" />
      <div className="text-text-secondary flex items-center gap-1 px-4 pt-3 pb-2 text-sm">
        <button
          type="button"
          aria-expanded={!folded}
          onClick={() => {
            if (!folded) setCreating(false);
            setFolded(!folded);
          }}
          className="hover:text-text-primary flex min-w-0 grow cursor-pointer items-center gap-1 text-left"
        >
          <Icon icon={folded ? ChevronRight : ChevronDown} className="shrink-0 text-xs" />
          <span className="truncate">
            <FormattedMessage defaultMessage="Characters" />
          </span>
        </button>

        <ButtonInline
          aria-label={intl.formatMessage({ defaultMessage: 'New character' })}
          title={intl.formatMessage({ defaultMessage: 'New character' })}
          aria-pressed={creating && !folded}
          onClick={() => {
            if (folded) {
              setFolded(false);
              setCreating(true);
            } else {
              setCreating((prev) => !prev);
            }
          }}
        >
          <Icon icon={Plus} />
        </ButtonInline>

        <ButtonInline
          aria-pressed={isDirectoryOpen}
          title={intl.formatMessage({ defaultMessage: 'All characters' })}
          onClick={() => togglePane({ type: 'CHARACTERS', spaceId })}
        >
          <span className="text-xs">
            <FormattedMessage defaultMessage="All" />
          </span>
        </ButtonInline>
      </div>

      {!folded && (
        <div>
          {creating && (
            <QuickCreateCharacterForm
              spaceId={spaceId}
              onCreated={handleCreated}
              onCancel={() => setCreating(false)}
              compact
              className="px-4 pt-1 pb-2.5"
            />
          )}

          {selection.visibleActive.map((character) => {
            const dotColor = resolveCharacterDisplayColor(
              character,
              lightOrDark,
              character.ownerId === currentUser.id ? currentUser : undefined,
            );
            return (
              <SidebarItem
                key={character.id}
                icon={
                  <span
                    aria-hidden
                    className={
                      dotColor == null
                        ? 'bg-text-subtle inline-block h-2.5 w-2.5 rounded-full'
                        : 'inline-block h-2.5 w-2.5 rounded-full'
                    }
                    style={dotColor == null ? undefined : { backgroundColor: dotColor }}
                  />
                }
                toggle={canToggle}
                active={openCharacterIds.has(character.id)}
                onClick={() =>
                  togglePane({ type: 'CHARACTER', spaceId, characterId: character.id })
                }
              >
                <span className="block truncate" title={character.name}>
                  {character.name}
                </span>
              </SidebarItem>
            );
          })}

          {footerLabel != null && (
            <div className="px-3 py-0.5">
              <button
                type="button"
                onClick={openDirectory}
                className="text-text-secondary hover:bg-sidebar-item-hover-bg hover:text-text-primary w-full cursor-pointer rounded py-1 pr-2 pl-7 text-left text-xs"
              >
                {footerLabel}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
