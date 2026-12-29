import Drama from '@boluo/icons/Drama';
import X from '@boluo/icons/X';
import { classifyLightOrDark } from '@boluo/theme';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { Kbd } from '@boluo/ui/Kbd';
import { Tooltip } from '@boluo/ui/Tooltip';
import { useAtomValue, useSetAtom } from 'jotai';
import { type FC, type RefObject, useEffect, useMemo, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { resolveCharacterDisplayColor } from '../../characters/color';
import {
  MAX_SHOWN_CANDIDATES,
  type QuickSwitch,
  quickSwitchHints,
} from '../../characters/quickSwitch';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { useHasPausedTyping } from '../../hooks/useHasPausedTyping';
import { useLoadCharacterReader } from '../../hooks/useLoadCharacterReader';
import { useMarkSuggestionsSeen } from '../../hooks/useMarkSuggestionsSeen';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { nameReaderAtom } from '../../state/name-reader';
import { type NameHelp, quickSwitchEnabledAtom } from '../../state/name-help';
import { useShownComposeHelp } from '../../hooks/useShownComposeHelp';
import { CharacterSelectorItem } from '../pane-channel/CharacterSelectorItem';
import { AbbreviationWithKey, ConfirmingKey, SpaceKey } from './CompletionHint';
import { ComposePopover, useComposePopover } from './ComposePopover';
import { QuickSwitchDescription } from './QuickSwitchDescription';

const IN_GAME_DELAY_MS = 250;
// Longer, because most of what is typed out of game is just chat.
const OUT_OF_GAME_DELAY_MS = 800;

type QuickSwitchHelp = Extract<NameHelp, { type: 'QuickSwitch' }>;

type ScreenPresence = 'Measuring' | 'OnScreen' | 'OffScreen';

const useScreenPresence = (element: HTMLElement | null): ScreenPresence => {
  const [observed, setObserved] = useState<{
    element: HTMLElement;
    presence: ScreenPresence;
  } | null>(null);
  useEffect(() => {
    if (element == null) return;
    const observer = new IntersectionObserver((entries) => {
      const isOnScreen = entries.at(-1)?.isIntersecting ?? false;
      setObserved({ element, presence: isOnScreen ? 'OnScreen' : 'OffScreen' });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  if (element == null) return 'OffScreen';
  return observed?.element === element ? observed.presence : 'Measuring';
};

const ConfirmationHint: FC<{ quickSwitch: QuickSwitch; typed: string; isOnlyKeyLeft: boolean }> = ({
  quickSwitch,
  typed,
  isOnlyKeyLeft,
}) => {
  if (quickSwitch.type === 'Match') {
    return (
      <AbbreviationWithKey
        abbreviation={typed}
        query={quickSwitch.query}
        confirmingKey=";"
        isOnlyKeyLeft={isOnlyKeyLeft}
      />
    );
  }
  return (
    <>
      <Kbd variant="small" bold>
        {typed}
      </Kbd>
      <ConfirmingKey isOnlyKeyLeft={isOnlyKeyLeft}>
        <SpaceKey />
      </ConfirmingKey>
    </>
  );
};

interface ContentProps {
  help: QuickSwitchHelp;
  fallbackAnchorRef: RefObject<HTMLElement | null>;
}

const QuickCharacterPopoverContent: FC<ContentProps> = ({ help, fallbackAnchorRef }) => {
  const { quickSwitch } = help;
  const intl = useIntl();
  const lightOrDark = classifyLightOrDark(useResolvedTheme());
  const setEnabled = useSetAtom(quickSwitchEnabledAtom);
  const { selfPreviewNameElementAtom, switchCharacterAtom, markQuickSwitchSeenAtom } =
    useChannelAtoms();
  const switchCharacter = useSetAtom(switchCharacterAtom);
  const { readName } = useAtomValue(nameReaderAtom);
  const nameElement = useAtomValue(selfPreviewNameElementAtom);
  const namePresence = useScreenPresence(nameElement);
  const { setReference, ...popover } = useComposePopover({
    open: namePresence !== 'Measuring',
    placement: namePresence === 'OnScreen' ? 'top-end' : 'top-start',
    gapPx: 4,
  });
  useEffect(() => {
    if (namePresence === 'Measuring') return;
    setReference(namePresence === 'OnScreen' ? nameElement : fallbackAnchorRef.current);
  }, [fallbackAnchorRef, namePresence, nameElement, setReference]);
  useMarkSuggestionsSeen(markQuickSwitchSeenAtom, popover.isPositioned);

  const { selected } = quickSwitch;
  const hints = useMemo(
    () => quickSwitchHints(quickSwitch, MAX_SHOWN_CANDIDATES, readName),
    [quickSwitch, readName],
  );
  return (
    <ComposePopover
      {...popover}
      groupLabel={intl.formatMessage({ defaultMessage: 'Quick switch' })}
      className="QuickCharacterPopover w-60 flex-col gap-1.5 rounded-sm shadow"
    >
      <div className="text-text-secondary flex items-center justify-between gap-2 text-xs">
        <Tooltip
          content={<QuickSwitchDescription />}
          placement="top-start"
          showsOnTouch
          className="inline-flex items-center gap-1"
        >
          <Drama />
          <FormattedMessage defaultMessage="Quick switch" />
        </Tooltip>
        <Tooltip
          content={
            <FormattedMessage defaultMessage="You can turn it on again by clicking your name." />
          }
          placement="top-end"
        >
          <ButtonInline
            small
            aria-label={intl.formatMessage({ defaultMessage: 'Turn off quick switch' })}
            onClick={() => setEnabled(false)}
          >
            <X />
            <FormattedMessage defaultMessage="Turn off" />
          </ButtonInline>
        </Tooltip>
      </div>
      {hints.map(({ character, typed }) => {
        const isSelected = character === selected;
        return (
          <CharacterSelectorItem
            key={character.id}
            character={character}
            current={isSelected}
            isDefault={false}
            displayColor={resolveCharacterDisplayColor(character, lightOrDark)}
            onSelect={switchCharacter}
            trailing={
              typed != null && (
                <ConfirmationHint
                  quickSwitch={quickSwitch}
                  typed={typed}
                  isOnlyKeyLeft={isSelected}
                />
              )
            }
          />
        );
      })}
    </ComposePopover>
  );
};

const DelayedQuickCharacterPopover: FC<ContentProps> = ({ help, fallbackAnchorRef }) => {
  const pauseMs = help.isDraftInGame ? IN_GAME_DELAY_MS : OUT_OF_GAME_DELAY_MS;
  if (!useHasPausedTyping(help.source, pauseMs)) return null;
  return <QuickCharacterPopoverContent help={help} fallbackAnchorRef={fallbackAnchorRef} />;
};

export const QuickCharacterPopover: FC<{ fallbackAnchorRef: RefObject<HTMLElement | null> }> = ({
  fallbackAnchorRef,
}) => {
  useLoadCharacterReader();
  const help = useShownComposeHelp('QuickSwitch');
  if (help == null) return null;
  return <DelayedQuickCharacterPopover help={help} fallbackAnchorRef={fallbackAnchorRef} />;
};
