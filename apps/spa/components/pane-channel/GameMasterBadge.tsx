import Gamemaster from '@boluo/icons/Gamemaster';
import { type FC } from 'react';
import React from 'react';
import { FormattedMessage } from 'react-intl';
import Icon from '@boluo/ui/Icon';
import { Tooltip } from '@boluo/ui/Tooltip';

export const GameMasterBadge: FC = React.memo(() => {
  return (
    <Tooltip
      content={<FormattedMessage defaultMessage="Game Master" />}
      showsOnTouch
      className="GameMasterBadge inline-block h-6"
    >
      <span className="text-text-muted bg-surface-muted/50 rounded px-1">
        <Icon icon={Gamemaster} className="" />
      </span>
    </Tooltip>
  );
});

GameMasterBadge.displayName = 'GameMasterBadge';
