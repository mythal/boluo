import { useUpdateSettings } from '@boluo/hooks/useUpdateSettings';
import type { InGameKey } from '@boluo/settings';
import { Select } from '@boluo/ui/Select';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { useInGameKey } from '../../hooks/useInGameKey';
import { useInGameKeyOptions } from '../../hooks/useInGameKeyOptions';
import { SettingsRow } from './SettingsLayout';

export const InGameKeyField: FC = () => {
  const inGameKey = useInGameKey();
  const { updateSettings } = useUpdateSettings();
  const options = useInGameKeyOptions();
  return (
    <SettingsRow
      label={<FormattedMessage defaultMessage="Toggle In Game" />}
      hint={
        inGameKey === 'tab' && (
          <FormattedMessage defaultMessage="Shift + Tab leaves the text box." />
        )
      }
    >
      {(control) => (
        <Select
          {...control}
          value={inGameKey}
          onChange={(event) => updateSettings({ inGameKey: event.target.value as InGameKey })}
        >
          {options.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      )}
    </SettingsRow>
  );
};
