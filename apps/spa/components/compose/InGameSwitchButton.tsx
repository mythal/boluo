import Mask from '@boluo/icons/Mask';
import { useAtomValue, useSetAtom } from 'jotai';
import { type FC } from 'react';
import { useIntl } from 'react-intl';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { InComposeButton } from './InComposeButton';
import { useDefaultInGame } from '../../hooks/useDefaultInGame';
import { Tooltip } from '@boluo/ui/Tooltip';
import { Kbd } from '@boluo/ui/Kbd';

export const InGameSwitchButton: FC = () => {
  const defaultInGame = useDefaultInGame();
  const { inGameAtom, composeAtom } = useChannelAtoms();

  const intl = useIntl();
  const inGame = useAtomValue(inGameAtom);
  const dispatch = useSetAtom(composeAtom);
  const title = intl.formatMessage({ defaultMessage: 'Toggle In Game' });
  return (
    <Tooltip
      placement="top-start"
      className="shrink-0 py-1"
      content={
        <>
          {title}
          <div className="py-2 text-right text-sm">
            <Kbd>Esc</Kbd>
          </div>
        </>
      }
    >
      <InComposeButton
        pressed={inGame}
        onClick={() =>
          dispatch({
            type: 'toggleInGame',
            payload: {
              defaultInGame,
            },
          })
        }
        label={title}
      >
        <Mask className={inGame ? '' : 'text-text-muted'} />
      </InComposeButton>
    </Tooltip>
  );
};
