import type { Character } from '@boluo/api';
import Archive from '@boluo/icons/Archive';
import Pin from '@boluo/icons/Pin';
import { Button } from '@boluo/ui/Button';
import type { FC, ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { CharacterDetailsButton } from '../pane-character/CharacterDetailsButton';

interface Props {
  character: Character;
  current: boolean;
  isDefault: boolean;
  displayColor?: string;
  trailing?: ReactNode;
  onSelect: (character: Character) => void;
}

export const CharacterSelectorItem: FC<Props> = ({
  character,
  current,
  isDefault,
  displayColor,
  trailing,
  onSelect,
}) => {
  const intl = useIntl();
  const archived = character.archivedAt != null;
  return (
    <div className="flex items-center gap-1">
      <Button
        small
        on={current}
        disabled={archived}
        onClick={() => onSelect(character)}
        className="min-h-8 min-w-0 grow justify-start"
        style={displayColor ? { borderColor: displayColor } : undefined}
      >
        <span className="min-w-0 truncate text-left" title={character.name}>
          {character.name}
        </span>
        {isDefault && (
          <span
            className="text-text-secondary ml-auto inline-flex shrink-0 items-center"
            title={intl.formatMessage({ defaultMessage: 'Default character' })}
          >
            <Pin />
            <span className="sr-only">
              <FormattedMessage defaultMessage="Default character" />
            </span>
          </span>
        )}
        {archived && (
          <span
            className="text-text-muted ml-auto inline-flex shrink-0 items-center"
            title={intl.formatMessage({ defaultMessage: 'Archived' })}
          >
            <Archive />
            <span className="sr-only">
              <FormattedMessage defaultMessage="Archived" />
            </span>
          </span>
        )}
        {trailing != null && <span className="ml-auto flex shrink-0 items-center">{trailing}</span>}
      </Button>
      <CharacterDetailsButton character={character} />
    </div>
  );
};
