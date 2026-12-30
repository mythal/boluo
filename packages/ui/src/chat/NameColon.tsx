import clsx from 'clsx';
import { type FC } from 'react';

/** Transparent instead of removed where a `MasterRule` takes its place, so that copied text keeps it. */
export const NameColon: FC<{ isMaster: boolean }> = ({ isMaster }) => (
  <span className={clsx('irc:inline hidden', isMaster && 'text-transparent')}>:</span>
);
