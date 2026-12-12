import type { Character, User } from '@boluo/api';
import { useMySpaceMember } from '@boluo/hooks/useQueryMySpaceMember';
import Plus from '@boluo/icons/Plus';
import { classifyLightOrDark } from '@boluo/theme';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import Icon from '@boluo/ui/Icon';
import { toggle } from '@boluo/utils/function';
import { useAtom, useAtomValue } from 'jotai';
import { atomWithStorage } from 'jotai/utils';
import { type FC, type ReactNode, useMemo, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { resolveCharacterDisplayColor } from '../../characters/color';
import { useCheckCurrentSpace } from '../../hooks/useCheckCurrentSpace';
import { useIsMobileViewport } from '../../breakpoint';
import { useOpenPane } from '../../hooks/useOpenPane';
import { usePortrayableCharacters } from '../../hooks/usePortrayableCharacters';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { isSamePane } from '../../state/panes';
import { openWorkspacePanesAtom } from '../../state/view.atoms';
import { selectSidebarCharacters } from '../pane-characters/characterList';
import { QuickCreateCharacterForm } from '../pane-characters/QuickCreateCharacterForm';
import { SidebarItem } from './SidebarItem';
import { SidebarSectionHeader } from './SidebarSectionHeader';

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
  const openPanes = useAtomValue(openWorkspacePanesAtom);
  const checkCurrentSpace = useCheckCurrentSpace(spaceId);
  const openPane = useOpenPane();
  const isMobile = useIsMobileViewport();
  const canToggle = !isMobile;
  const lightOrDark = classifyLightOrDark(useResolvedTheme());

  const selection = useMemo(
    () => (characters == null ? null : selectSidebarCharacters(characters, currentUser?.id)),
    [characters, currentUser?.id],
  );

  const openCharacterIds = useMemo(() => {
    const ids = new Set<string>();
    for (const pane of openPanes) {
      if (pane.type === 'CHARACTER' && pane.spaceId === spaceId) {
        ids.add(pane.characterId);
      }
    }
    return ids;
  }, [openPanes, spaceId]);

  const isDirectoryOpen = useMemo(
    () => openPanes.some((pane) => isSamePane(pane, { type: 'CHARACTERS', spaceId })),
    [openPanes, spaceId],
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
    openPane({ type: 'CHARACTER', spaceId, characterId: character.id }, 'auto');
  };

  const openDirectory = () => {
    openPane({ type: 'CHARACTERS', spaceId }, 'auto');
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
      <div className="border-sidebar-border mx-4 mb-1 border-t" />
      <SidebarSectionHeader
        title={<FormattedMessage defaultMessage="Characters" />}
        folded={folded}
        onToggleFold={() => {
          if (!folded) setCreating(false);
          setFolded(!folded);
        }}
        actions={
          <>
            <ButtonInline
              aria-label={intl.formatMessage({ defaultMessage: 'New character' })}
              title={intl.formatMessage({ defaultMessage: 'New character' })}
              aria-pressed={creating && !folded}
              onClick={() => {
                if (folded) {
                  setFolded(false);
                  setCreating(true);
                } else {
                  setCreating(toggle);
                }
              }}
            >
              <Icon icon={Plus} />
            </ButtonInline>

            <ButtonInline
              aria-pressed={isDirectoryOpen}
              title={intl.formatMessage({ defaultMessage: 'All characters' })}
              onClick={() =>
                openPane({ type: 'CHARACTERS', spaceId }, 'auto', { toggle: canToggle })
              }
            >
              <span className="text-xs">
                <FormattedMessage defaultMessage="All" />
              </span>
            </ButtonInline>
          </>
        }
      />

      {!folded && (
        <div>
          {creating && (
            <QuickCreateCharacterForm
              spaceId={spaceId}
              onCreated={handleCreated}
              onCancel={() => setCreating(false)}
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
                  openPane({ type: 'CHARACTER', spaceId, characterId: character.id }, 'auto', {
                    toggle: canToggle,
                  })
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
