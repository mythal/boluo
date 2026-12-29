import { useUpdateSettings } from '@boluo/hooks/useUpdateSettings';
import type { HanMatching } from '@boluo/settings';
import { Select } from '@boluo/ui/Select';
import { type FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useHanMatching } from '../../hooks/useHanMatching';
import { SettingsRow } from './SettingsLayout';

export const HanMatchingField: FC = () => {
  const intl = useIntl();
  const hanMatching = useHanMatching();
  const { updateSettings } = useUpdateSettings();
  const options: Array<{ value: HanMatching; label: string }> = [
    { value: 'pinyin', label: intl.formatMessage({ defaultMessage: 'Normal (full pinyin)' }) },
    {
      value: 'off',
      label: intl.formatMessage({ defaultMessage: 'Off', description: 'Matching of characters' }),
    },
    { value: 'xiaohe', label: intl.formatMessage({ defaultMessage: 'Xiaohe double pinyin' }) },
    { value: 'ziranma', label: intl.formatMessage({ defaultMessage: 'Ziranma double pinyin' }) },
    {
      value: 'microsoft',
      label: intl.formatMessage({ defaultMessage: 'Microsoft / Sogou double pinyin' }),
    },
    {
      value: 'japanese',
      label: intl.formatMessage({ defaultMessage: 'Japanese readings (inaccurate)' }),
    },
  ];
  return (
    <SettingsRow
      label={<FormattedMessage defaultMessage="Chinese character matching" />}
      hint={
        <FormattedMessage defaultMessage="How to match Chinese characters by their readings." />
      }
    >
      {(control) => (
        <Select
          {...control}
          value={hanMatching}
          onChange={(event) => updateSettings({ hanMatching: event.target.value as HanMatching })}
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
