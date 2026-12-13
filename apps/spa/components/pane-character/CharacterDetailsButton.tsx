import HatGlasses from '@boluo/icons/HatGlasses';
import { Button } from '@boluo/ui/Button';
import clsx from 'clsx';
import { type FC } from 'react';
import { useIntl } from 'react-intl';
import { useIsPaneOpen, useOpenPane } from '../../hooks/useOpenPane';

interface Props {
  spaceId: string;
  characterId: string;
  className?: string;
}

export const CharacterDetailsButton: FC<Props> = ({ spaceId, characterId, className }) => {
  const intl = useIntl();
  const openPane = useOpenPane();
  const open = useIsPaneOpen({ type: 'CHARACTER', spaceId, characterId });

  return (
    <Button
      small
      on={open}
      active={open}
      aria-label={intl.formatMessage({ defaultMessage: 'Toggle character details' })}
      onClick={() =>
        openPane({ type: 'CHARACTER', spaceId, characterId }, 'auto', { toggle: true })
      }
      className={clsx('shrink-0 px-2', className)}
    >
      <HatGlasses />
    </Button>
  );
};
