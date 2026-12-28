import Trash from '@boluo/icons/Trash';
import { useSetAtom } from 'jotai';
import { memo, useCallback } from 'react';
import { useIntl } from 'react-intl';
import { useComposeAtom } from '../../hooks/useComposeAtom';
import { Delay } from '@boluo/ui/Delay';
import { FallbackIcon } from '@boluo/ui/FallbackIcon';
import { Button } from '@boluo/ui/Button';
import Icon from '@boluo/ui/Icon';
import { PaneTooltip } from '../pane/PaneTooltip';

export const RemoveMediaButton = memo(() => {
  const intl = useIntl();
  const composeAtom = useComposeAtom();
  const dispatch = useSetAtom(composeAtom);
  const removeMedia = useCallback(() => {
    dispatch({ type: 'media', payload: { media: null } });
  }, [dispatch]);
  const label = intl.formatMessage({ defaultMessage: 'Remove attachment' });
  return (
    <PaneTooltip label={label}>
      <Button small onClick={removeMedia} aria-label={label}>
        <Delay fallback={<FallbackIcon />}>
          <Icon icon={Trash} />
        </Delay>
      </Button>
    </PaneTooltip>
  );
});

RemoveMediaButton.displayName = 'RemoveMediaButton';
