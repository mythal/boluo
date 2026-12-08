import HatGlasses from '@boluo/icons/HatGlasses';
import { Button } from '@boluo/ui/Button';
import clsx from 'clsx';
import type { FC } from 'react';
import { useIntl } from 'react-intl';
import { useToggleCharacterPane } from '../../hooks/useToggleCharacterPane';

interface Props {
  spaceId: string;
  characterId: string;
  className?: string;
}

export const CharacterDetailsButton: FC<Props> = ({ spaceId, characterId, className }) => {
  const intl = useIntl();
  const { isCharacterPaneOpen, toggleCharacterDetails } = useToggleCharacterPane(spaceId);
  const open = isCharacterPaneOpen(characterId);

  return (
    <Button
      small
      on={open}
      active={open}
      aria-label={intl.formatMessage({ defaultMessage: 'Toggle character details' })}
      onClick={() => toggleCharacterDetails(characterId)}
      className={clsx('shrink-0 px-2', className)}
    >
      <HatGlasses />
    </Button>
  );
};
