'use client';
import type { AriaAttributes, FC } from 'react';
import { useIntl } from 'react-intl';
import { Select } from './Select';
import { TextInput } from './TextInput';

interface Props extends Pick<AriaAttributes, 'aria-describedby' | 'aria-invalid'> {
  id?: string;
  value: string;
  onChange: (value: string) => void;
}

const items = [
  { label: 'D6', value: 'd6' },
  { label: 'D8', value: 'd8' },
  { label: 'D10', value: 'd10' },
  { label: 'D20', value: 'd20' },
  { label: 'D100', value: 'd100' },
];

const getSelectValue = (value: string): string => {
  const predefined = items.find((item) => item.value === value);
  return predefined ? value : 'custom';
};

const getCustomNumber = (value: string): number => {
  if (value === 'custom') return 4;
  const match = value.match(/^d(\d+)$/);
  return match?.[1] ? parseInt(match[1], 10) : 4;
};

export const DiceSelect: FC<Props> = ({ id, value, onChange, ...aria }) => {
  const intl = useIntl();
  const customLabel = intl.formatMessage({
    defaultMessage: 'Custom',
    description: 'Custom dice type',
  });
  const selectValue = getSelectValue(value);

  const handleSelectChange: React.ChangeEventHandler<HTMLSelectElement> = (event) => {
    const newValue = event.target.value;
    if (newValue === 'custom') {
      onChange('d4');
    } else {
      onChange(newValue);
    }
  };

  const handleNumberChange: React.ChangeEventHandler<HTMLInputElement> = (event) => {
    const num = parseInt(event.target.value, 10);
    if (num >= 2) {
      onChange(`d${num}`);
    }
  };

  return (
    <div className="flex gap-1">
      <Select {...aria} id={id} value={selectValue} onChange={handleSelectChange}>
        {items.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
        <option value="custom">{customLabel}</option>
      </Select>
      <TextInput
        aria-label={customLabel}
        type="number"
        max={1000}
        min={2}
        value={getCustomNumber(value)}
        onChange={handleNumberChange}
        className="w-20"
      />
    </div>
  );
};
