import { ButtonInline } from '@boluo/ui/ButtonInline';
import { useAtomValue, useSetAtom } from 'jotai';
import { type FC, type RefObject, useMemo } from 'react';
import { FormattedMessage } from 'react-intl';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { usePortrayableCharacters } from '../../hooks/usePortrayableCharacters';
import { modalPaneAtom } from '../../state/view.atoms';
import { getShortestCharacterIdentifier } from '../../characters/directory';
import { ComposePopover, useTextAreaPopover } from './ComposePopover';

interface Props {
  spaceId: string;
  anchorRef: RefObject<HTMLElement | null>;
}

export const AsCharacterPopover: FC<Props> = ({ spaceId, anchorRef }) => {
  const { composeAtom, asTargetAtom, composeHelpTypeAtom } = useChannelAtoms();
  const asTarget = useAtomValue(asTargetAtom);
  const helpType = useAtomValue(composeHelpTypeAtom);
  const isPlaceTaken = helpType === 'QuickSwitch' || helpType === 'Whisper';
  const hasModal = useAtomValue(modalPaneAtom) != null;
  const dispatch = useSetAtom(composeAtom);
  const { suggest } = usePortrayableCharacters(spaceId);
  const suggestions = useMemo(
    () => (asTarget?.type === 'TemporaryName' ? suggest(asTarget.name) : []),
    [asTarget, suggest],
  );
  const isOpen = suggestions.length > 0 && !hasModal && !isPlaceTaken;
  const popover = useTextAreaPopover(isOpen, anchorRef);
  if (!isOpen) return null;

  return (
    <ComposePopover
      {...popover}
      className="border-border-default text-text-muted max-w-[min(28rem,calc(100vw-1rem))] flex-wrap items-center gap-x-2 gap-y-1 rounded text-xs shadow-lg"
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
    </ComposePopover>
  );
};
