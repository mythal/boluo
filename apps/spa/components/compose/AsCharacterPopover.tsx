import { ButtonInline } from '@boluo/ui/ButtonInline';
import { useAtomValue, useSetAtom } from 'jotai';
import { type FC, type RefObject, useEffect, useMemo } from 'react';
import { FormattedMessage } from 'react-intl';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { usePortrayableCharacters } from '../../hooks/usePortrayableCharacters';
import { modalPaneAtom } from '../../state/view.atoms';
import { autoUpdate, flip, FloatingPortal, offset, shift, useFloating } from '@floating-ui/react';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import { getShortestCharacterIdentifier } from '../../characters/directory';
import { keepTextBoxFocused } from './keepTextBoxFocused';

interface Props {
  spaceId: string;
  anchorRef: RefObject<HTMLElement | null>;
}

export const AsCharacterPopover: FC<Props> = ({ spaceId, anchorRef }) => {
  const { composeAtom, asTargetAtom } = useChannelAtoms();
  const asTarget = useAtomValue(asTargetAtom);
  const hasModal = useAtomValue(modalPaneAtom) != null;
  const dispatch = useSetAtom(composeAtom);
  const { suggest } = usePortrayableCharacters(spaceId);
  const suggestions = useMemo(
    () => (asTarget?.type === 'TemporaryName' ? suggest(asTarget.name) : []),
    [asTarget, suggest],
  );
  const isOpen = suggestions.length > 0 && !hasModal;
  const { refs, floatingStyles } = useFloating({
    open: isOpen,
    placement: 'top-start',
    middleware: [offset(6), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  useEffect(() => {
    setReference(anchorRef.current);
  }, [anchorRef, setReference]);
  if (!isOpen) return null;

  return (
    <FloatingPortal>
      <div
        ref={setFloating}
        style={floatingStyles}
        className="border-border-default bg-surface-unit text-text-muted z-overlay flex max-w-[min(28rem,calc(100vw-1rem))] flex-wrap items-center gap-x-2 gap-y-1 rounded border px-3 py-2 text-xs shadow-lg"
        onPointerDown={(event) => event.stopPropagation()}
        onMouseDown={keepTextBoxFocused}
      >
        <FormattedMessage defaultMessage="A matching character is available:" />
        {suggestions.map((character) => (
          <ButtonInline
            key={character.id}
            onClick={() =>
              dispatch({
                type: 'setAsTargetText',
                payload: {
                  text: `@${getShortestCharacterIdentifier(character)}`,
                  setInGame: true,
                },
              })
            }
            className="text-xs"
          >
            {character.name}
          </ButtonInline>
        ))}
      </div>
    </FloatingPortal>
  );
};
