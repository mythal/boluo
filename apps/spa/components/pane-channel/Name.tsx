import Gamemaster from '@boluo/icons/Gamemaster';
import TriangleAlert from '@boluo/icons/TriangleAlert';
import { Delay } from '@boluo/ui/Delay';
import { FallbackIcon } from '@boluo/ui/FallbackIcon';
import Icon from '@boluo/ui/Icon';
import { NameBox } from '@boluo/ui/chat/NameBox';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import {
  FloatingPortal,
  autoUpdate,
  flip,
  hide,
  offset,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
} from '@floating-ui/react';
import { useCallback, useMemo, useRef, useState, type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { useMember } from '../../hooks/useMember';
import { useMessageColor } from '../../hooks/useMessageColor';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { NameCharacterPanel } from './NameCharacterPanel';
import { NamePortraitPreview } from './NamePortraitPreview';
import { NameUserPanel } from './NameUserPanel';

interface Props {
  name: string | undefined | null;
  inGame: boolean;
  userId: string;
  isMaster: boolean;
  self: boolean;
  isPreview?: boolean;
  messageColor?: string | null | undefined;
  colorSeed?: string | null;
  characterId?: string | null;
  portraitId?: string | null;
  layout?: 'plate' | 'inline';
  disablePortraitPreview?: boolean;
}

export const Name: FC<Props> = ({
  name,
  isMaster,
  inGame,
  userId,
  messageColor,
  colorSeed,
  characterId,
  portraitId,
  layout = 'plate',
  disablePortraitPreview = false,
}) => {
  const member = useMember();
  const theme = useResolvedTheme();
  const [isOpen, setIsOpen] = useState(false);
  const { refs, floatingStyles, middlewareData, placement, context } = useFloating({
    open: isOpen,
    onOpenChange: handleOpenChange,
    placement: 'top-start',
    middleware: [
      flip({ mainAxis: true, crossAxis: false }),
      shift(),
      offset({ mainAxis: 4, crossAxis: -4 }),
      hide(),
    ],
    whileElementsMounted: autoUpdate,
  });
  const isPinnedRef = useRef(false);
  const handlePinPosition = useCallback(
    (pinned: boolean) => {
      const nameElement = refs.domReference.current;
      if (nameElement == null || isPinnedRef.current === pinned) return;
      isPinnedRef.current = pinned;
      if (pinned) {
        const pinnedRect = DOMRect.fromRect(nameElement.getBoundingClientRect());
        refs.setPositionReference({ getBoundingClientRect: () => pinnedRect });
      } else {
        refs.setPositionReference(nameElement);
      }
    },
    [refs],
  );
  function handleOpenChange(nextOpen: boolean) {
    // Closing can commit an unfinished input, which pins after the panel has already unpinned.
    if (nextOpen) handlePinPosition(false);
    setIsOpen(nextOpen);
  }
  const { setReference, setFloating } = useFloatingSetters(refs);
  const click = useClick(context);
  const dismiss = useDismiss(context);
  const { getReferenceProps, getFloatingProps } = useInteractions([click, dismiss]);
  const isEmptyName = name === '' || name == null;
  const color = useMessageColor(userId, inGame, messageColor, colorSeed);
  const masterIcon = useMemo(
    () => <Icon icon={Gamemaster} className="inline-block h-[1em] w-[1em]" />,
    [],
  );

  const nameLabel = isEmptyName ? (
    <span className="font-pixel text-[12.5px]">
      <Delay fallback={<FallbackIcon />}>
        <Icon className="mr-1" icon={TriangleAlert} />
      </Delay>
      <FormattedMessage defaultMessage="No Name" />
    </span>
  ) : (
    name
  );
  return (
    <>
      <NameBox
        layout={layout}
        pressed={isOpen}
        interactive={userId != null}
        color={color}
        theme={theme}
        inGame={inGame}
        icon={isMaster && layout === 'plate' ? masterIcon : undefined}
        ref={setReference}
        {...getReferenceProps()}
      >
        {nameLabel}
      </NameBox>

      {!disablePortraitPreview && characterId != null && portraitId != null && member != null && (
        <NamePortraitPreview
          spaceId={member.space.spaceId}
          assetId={portraitId}
          characterName={name ?? ''}
          nameElement={context.elements.domReference}
          cardOpen={isOpen}
          onOpenCard={() => handleOpenChange(true)}
        />
      )}

      {isOpen && userId && (
        <FloatingPortal>
          <div
            ref={setFloating}
            style={floatingStyles}
            {...getFloatingProps({
              onPointerDown: (event) => event.stopPropagation(),
            })}
            className={
              middlewareData.hide?.referenceHidden === true ? 'z-overlay hidden' : 'z-overlay'
            }
          >
            {characterId != null && member != null ? (
              <NameCharacterPanel
                characterId={characterId}
                spaceId={member.space.spaceId}
                userId={userId}
                portraitId={portraitId}
                playerDetailsPosition={placement.startsWith('top') ? 'before' : 'after'}
                onPinPosition={handlePinPosition}
                onClose={() => setIsOpen(false)}
              />
            ) : (
              <NameUserPanel userId={userId} />
            )}
          </div>
        </FloatingPortal>
      )}
    </>
  );
};
