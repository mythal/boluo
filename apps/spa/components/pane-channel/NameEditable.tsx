import clsx from 'clsx';
import ChevronDown from '@boluo/icons/ChevronDown';
import { useCallback, useEffect, useMemo, useState, type FC, type ReactNode } from 'react';
import { FormattedMessage } from 'react-intl';
import {
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
} from '@floating-ui/react';
import { NameBox } from '@boluo/ui/chat/NameBox';
import { MissingNameLabel } from './MissingNameLabel';
import { NameEditContent } from './NameEditContent';
import { SelectedCharacterPortraitPreview } from './SelectedCharacterPortraitPreview';
import { type MemberWithUser } from '@boluo/api';
import Icon from '@boluo/ui/Icon';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { useVirtualKeybroadChange } from '../../hooks/useVirtualKeybroadChange';
import { CharacterPopover } from './CharacterPopover';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';

interface Props {
  name: string | undefined | null;
  inGame: boolean;
  color: string;
  isMaster: boolean;
  self: boolean;
  isPreview?: boolean;
  member: MemberWithUser;
  portraitCharacterId: string | null;
  originalPortraitId?: string | null;
}

export const NameEditable: FC<Props> = ({
  name,
  inGame,
  isMaster,
  color,
  member,
  portraitCharacterId,
  originalPortraitId,
}) => {
  const theme = useResolvedTheme();
  const {
    composeAtom,
    selfPreviewNamePanelOpenAtom,
    selfPreviewNameElementAtom,
    composeHelpTypeAtom,
    dismissNamePromptAtom,
  } = useChannelAtoms();
  const dispatch = useSetAtom(composeAtom);
  const dismissNamePrompt = useSetAtom(dismissNamePromptAtom);
  const setNameElement = useSetAtom(selfPreviewNameElementAtom);
  const [isOpened, setIsOpened] = useAtom(selfPreviewNamePanelOpenAtom);
  const [content, setContent] = useState<'name' | 'characters'>('name');
  const isEmptyName = name === '' || name == null;
  const isNeeded = useAtomValue(composeHelpTypeAtom) === 'ChooseName';
  useEffect(() => {
    if (isNeeded) dispatch({ type: 'showNamePrompt', payload: {} });
  }, [dispatch, isNeeded]);
  const isOpen = isOpened || isNeeded;
  const close = () => {
    setIsOpened(false);
    setContent('name');
    dismissNamePrompt();
  };

  const icon: ReactNode = useMemo(() => {
    return (
      <Icon
        icon={ChevronDown}
        className={clsx(
          'text inline-block h-[1em] w-[1em] transition-all duration-100',
          isOpen ? 'rotate-180' : 'text-text-muted',
        )}
      />
    );
  }, [isOpen]);

  const { refs, floatingStyles, context, update } = useFloating({
    open: isOpen,
    onOpenChange: (open) => {
      if (open) setIsOpened(true);
      else close();
    },
    placement: 'top-end',
    // The hide middleware will cause the keyboard flickering in Android
    middleware: [
      flip({ mainAxis: true, crossAxis: false }),
      shift(),
      offset({ mainAxis: 0, crossAxis: 0 }),
    ],
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);

  const setNameBox = useCallback(
    (element: HTMLElement | null) => {
      setReference(element);
      setNameElement(element);
    },
    [setNameElement, setReference],
  );

  useVirtualKeybroadChange(update);

  const click = useClick(context);
  const dismiss = useDismiss(context);

  const keepOpenOnceNamed = () => setIsOpened(true);

  const { getReferenceProps, getFloatingProps } = useInteractions([click, dismiss]);

  return (
    <>
      <NameBox
        interactive
        pressed={isOpen}
        color={color}
        theme={theme}
        inGame={inGame}
        isMaster={isMaster}
        ref={setNameBox}
        icon={icon}
        {...getReferenceProps()}
      >
        {isEmptyName ? (
          <MissingNameLabel className="text-sm">
            <FormattedMessage defaultMessage="Choose Character" />
          </MissingNameLabel>
        ) : (
          name
        )}
      </NameBox>

      {isOpen && (
        <FloatingPortal>
          <div
            ref={setFloating}
            className="bg-surface-unit z-overlay rounded-sm border px-4 py-3 shadow"
            style={floatingStyles}
            {...getFloatingProps()}
            onPointerDownCapture={keepOpenOnceNamed}
            onFocusCapture={keepOpenOnceNamed}
          >
            <SelectedCharacterPortraitPreview
              spaceId={member.space.spaceId}
              characterId={portraitCharacterId}
              defaultPortraitId={originalPortraitId}
            />
            {content === 'name' ? (
              <NameEditContent
                member={member}
                dismiss={close}
                onViewAllCharacters={() => setContent('characters')}
              />
            ) : (
              <CharacterPopover member={member} onBack={() => setContent('name')} />
            )}
          </div>
        </FloatingPortal>
      )}
    </>
  );
};
