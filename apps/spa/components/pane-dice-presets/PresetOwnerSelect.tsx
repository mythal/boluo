import type { Character } from '@boluo/api';
import { Select } from '@boluo/ui/Select';
import type { FC } from 'react';
import { useIntl } from 'react-intl';

interface Props {
  characters: readonly Character[];
  character: Character | null;
  onChange: (character: Character | null) => void;
}

export const PresetOwnerSelect: FC<Props> = ({ characters, character, onChange }) => {
  const intl = useIntl();
  // The chosen character may have been archived since.
  const options =
    character === null || characters.some(({ id }) => id === character.id)
      ? characters
      : [...characters, character];
  if (options.length === 0) return null;
  return (
    <div className="min-w-0 flex-1">
      <Select
        aria-label={intl.formatMessage({ defaultMessage: 'Presets of' })}
        value={character?.id ?? ''}
        onChange={(event) => onChange(options.find(({ id }) => id === event.target.value) ?? null)}
      >
        <option value="">{intl.formatMessage({ defaultMessage: 'Space' })}</option>
        {options.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </Select>
    </div>
  );
};
