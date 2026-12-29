import type { InGameKey } from '@boluo/settings';
import { isApple } from '@boluo/utils/browser';
import { useIntl } from 'react-intl';

export const useInGameKeyOptions = (): ReadonlyArray<{ value: InGameKey; label: string }> => {
  const intl = useIntl();
  return [
    { value: 'escape', label: 'Esc' },
    { value: 'tab', label: 'Tab' },
    { value: 'mod-i', label: `${isApple() ? '⌘' : 'Ctrl'} + I` },
    { value: 'none', label: intl.formatMessage({ defaultMessage: 'No key' }) },
  ];
};
