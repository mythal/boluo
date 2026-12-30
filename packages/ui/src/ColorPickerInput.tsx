import clsx from 'clsx';
import { type ChangeEvent, type FC } from 'react';
import { TextInput } from './TextInput';

export interface ColorPickerInputProps {
  label: string;
  colorValue: string;
  textValue: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  textInputClassName?: string;
}

export const ColorPickerInput: FC<ColorPickerInputProps> = ({
  label,
  colorValue,
  textValue,
  onChange,
  disabled,
  placeholder = '#RRGGBB',
  textInputClassName,
}) => {
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value);

  return (
    <div className="flex items-center gap-2">
      <input
        aria-label={label}
        type="color"
        value={colorValue}
        onChange={handleChange}
        disabled={disabled}
        className="border-border-default h-8 w-8 cursor-pointer rounded-sm border bg-transparent p-0.5"
      />
      <TextInput
        aria-label={label}
        type="text"
        value={textValue}
        onChange={handleChange}
        placeholder={placeholder}
        disabled={disabled}
        className={clsx('h-8 w-28 font-mono text-sm', textInputClassName)}
      />
    </div>
  );
};
