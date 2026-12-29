import type { InGameKey } from '@boluo/settings';
import { Kbd } from '@boluo/ui/Kbd';
import { type FC, Fragment } from 'react';
import { inGameKeyParts } from '../in-game-key';

export const InGameKeyKbd: FC<{ inGameKey: Exclude<InGameKey, 'none'> }> = ({ inGameKey }) =>
  inGameKeyParts(inGameKey).map((part, index) => (
    <Fragment key={part}>
      {index > 0 && <span> + </span>}
      <Kbd variant="small">{part}</Kbd>
    </Fragment>
  ));
