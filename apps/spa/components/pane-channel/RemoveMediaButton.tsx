import Trash from '@boluo/icons/Trash';
import { useSetAtom } from 'jotai';
import { memo, useCallback } from 'react';
import { useIntl } from 'react-intl';
import { useComposeAtom } from '../../hooks/useComposeAtom';
import { Delay } from '@boluo/ui/Delay';
import { FallbackIcon } from '@boluo/ui/FallbackIcon';
import { Button } from '@boluo/ui/Button';
import Icon from '@boluo/ui/Icon';
import { Tooltip } from '@boluo/ui/Tooltip';

export const RemoveMediaButton = memo(() => {
  const intl = useIntl();
  const composeAtom = useComposeAtom();
  const dispatch = useSetAtom(composeAtom);
  const removeMedia = useCallback(() => {
    dispatch({ type: 'media', payload: { media: null } });
  }, [dispatch]);
  const label = intl.formatMessage({ defaultMessage: 'Remove attachment' });
  return (
    <Tooltip content={label}>
      <Button small onClick={removeMedia} aria-label={label}>
        <Delay fallback={<FallbackIcon />}>
          <Icon icon={Trash} />
        </Delay>
      </Button>
    </Tooltip>
  );
});

RemoveMediaButton.displayName = 'RemoveMediaButton';
