import { useMutateSettings } from '@boluo/hooks/useMutateSettings';
import type { HanMatching } from '@boluo/settings';
import { Select } from '@boluo/ui/Select';
import { neverMind } from '@boluo/utils/function';
import { type FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useHanMatching } from '../../hooks/useHanMatching';
import { SettingsRow } from './SettingsLayout';

export const HanMatchingField: FC = () => {
  const intl = useIntl();
  const hanMatching = useHanMatching();
  const { trigger: updateSettings } = useMutateSettings();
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
  ];
  const handleChange = (hanMatching: HanMatching) => {
    void updateSettings(
      { hanMatching },
      { optimisticData: (current) => ({ ...current, hanMatching }) },
    ).catch(neverMind);
  };
  return (
    <SettingsRow
      label={<FormattedMessage defaultMessage="Chinese character matching" />}
      hint={
        <FormattedMessage defaultMessage="How to type Chinese characters when finding characters, states and commands." />
      }
    >
      {(control) => (
        <Select
          {...control}
          value={hanMatching}
          onChange={(event) => handleChange(event.target.value as HanMatching)}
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
