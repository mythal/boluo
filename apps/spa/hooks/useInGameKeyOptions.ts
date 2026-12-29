import type { InGameKey } from '@boluo/settings';
import { useIntl } from 'react-intl';
import { inGameKeyParts } from '../in-game-key';

const KEYS = ['escape', 'tab', 'mod-i'] as const;

export const useInGameKeyOptions = (): ReadonlyArray<{ value: InGameKey; label: string }> => {
  const intl = useIntl();
  return [
    ...KEYS.map((value) => ({ value, label: inGameKeyParts(value).join(' + ') })),
    { value: 'none', label: intl.formatMessage({ defaultMessage: 'No key' }) },
  ];
};
