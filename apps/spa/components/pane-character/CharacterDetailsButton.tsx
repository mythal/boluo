import type { Character } from '@boluo/api';
import HatGlasses from '@boluo/icons/HatGlasses';
import { Button } from '@boluo/ui/Button';
import clsx from 'clsx';
import { type FC } from 'react';
import { useIntl } from 'react-intl';
import { useIsPaneOpen, useOpenPane } from '../../hooks/useOpenPane';
import { CharacterMiniPortrait } from './CharacterMiniPortrait';

interface Props {
  character: Pick<Character, 'id' | 'spaceId' | 'scopeId'>;
  className?: string;
}

export const CharacterDetailsButton: FC<Props> = ({ character, className }) => {
  const { id: characterId, spaceId } = character;
  const intl = useIntl();
  const openPane = useOpenPane();
  const open = useIsPaneOpen({ type: 'CHARACTER', spaceId, characterId });

  return (
    <Button
      small
      on={open}
      aria-label={intl.formatMessage({ defaultMessage: 'Toggle character details' })}
      onClick={() =>
        openPane({ type: 'CHARACTER', spaceId, characterId }, 'auto', { toggle: true })
      }
      className={clsx('h-8 w-8 shrink-0 px-0!', className)}
    >
      <CharacterMiniPortrait character={character} fallback={<HatGlasses />} />
    </Button>
  );
};
