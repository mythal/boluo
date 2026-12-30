import ChevronDown from '@boluo/icons/ChevronDown';
import { useUpdateSettings } from '@boluo/hooks/useUpdateSettings';
import type { InGameKey } from '@boluo/settings';
import { type FC, type RefObject } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useInGameKey } from '../../hooks/useInGameKey';
import { useInGameKeyOptions } from '../../hooks/useInGameKeyOptions';
import { canDetectListClose, useSelectListClose } from '../../hooks/useSelectListClose';
import { InGameKeyKbd } from '../InGameKeyKbd';

interface Props {
  ref: RefObject<HTMLSelectElement | null>;
  onFocus: (previous: EventTarget | null) => void;
  onPress: (event: MouseEvent) => void;
  onListClose: () => void;
}

/** Looks like the plain hint of a shortcut, with an invisible select on top. */
export const InGameKeySelect: FC<Props> = ({ ref, onFocus, onPress, onListClose }) => {
  const intl = useIntl();
  const inGameKey = useInGameKey();
  const { updateSettings } = useUpdateSettings();
  const options = useInGameKeyOptions();
  const watchOpeningList = useSelectListClose(ref, onListClose);
  return (
    <span className="group/key relative inline-flex items-center rounded-xs has-focus-visible:ring-1">
      {inGameKey === 'none' ? (
        <span className="opacity-60">
          <FormattedMessage defaultMessage="No key" />
        </span>
      ) : (
        <InGameKeyKbd inGameKey={inGameKey} />
      )}
      <ChevronDown className="text-xs opacity-40 group-hover/key:opacity-100" />
      <select
        ref={ref}
        aria-label={intl.formatMessage({ defaultMessage: 'Shortcut' })}
        className="bg-tooltip-bg text-tooltip-text absolute inset-0 w-full cursor-pointer opacity-0"
        value={inGameKey}
        onFocus={(event) => onFocus(event.relatedTarget)}
        onMouseDown={(event) => {
          onPress(event.nativeEvent);
          watchOpeningList();
        }}
        onChange={(event) => {
          updateSettings({ inGameKey: event.target.value as InGameKey });
          if (!canDetectListClose) onListClose();
        }}
      >
        {options.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </span>
  );
};
