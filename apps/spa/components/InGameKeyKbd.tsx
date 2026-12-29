import type { InGameKey } from '@boluo/settings';
import { Kbd } from '@boluo/ui/Kbd';
import { isApple } from '@boluo/utils/browser';
import { type ComponentProps, type FC } from 'react';

interface Props {
  inGameKey: Exclude<InGameKey, 'none'>;
  variant?: ComponentProps<typeof Kbd>['variant'];
}

export const InGameKeyKbd: FC<Props> = ({ inGameKey, variant }) => {
  switch (inGameKey) {
    case 'escape':
      return <Kbd variant={variant}>Esc</Kbd>;
    case 'tab':
      return <Kbd variant={variant}>Tab</Kbd>;
    case 'mod-i':
      return (
        <>
          <Kbd variant={variant}>{isApple() ? '⌘' : 'Ctrl'}</Kbd>
          <span> + </span>
          <Kbd variant={variant}>I</Kbd>
        </>
      );
  }
};
