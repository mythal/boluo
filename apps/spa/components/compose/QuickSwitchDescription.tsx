import { Kbd } from '@boluo/ui/Kbd';
import type { FC } from 'react';
import { FormattedMessage } from 'react-intl';

export const QuickSwitchDescription: FC = () => (
  <span className="block max-w-64">
    <FormattedMessage
      defaultMessage="Quick switch: start with part of a character’s name or alias, then press {key} to switch to that character."
      values={{ key: <Kbd bold>;</Kbd> }}
    />
  </span>
);
