import { useQueryCharacters } from '@boluo/hooks/useQueryCharacters';
import HatGlasses from '@boluo/icons/HatGlasses';
import { Badge } from '@boluo/ui/Badge';
import Icon from '@boluo/ui/Icon';
import type { FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { usePaneToggle } from '../../hooks/usePaneToggle';

interface Props {
  spaceId: string;
}

export const SpaceCharactersBadge: FC<Props> = ({ spaceId }) => {
  const { data: characters, error } = useQueryCharacters({
    spaceId,
    includeArchived: true,
    portrayableOnly: false,
  });
  const toggleChild = usePaneToggle({ child: '2/3' });

  if (error != null && characters == null) {
    return null;
  }

  const count =
    characters == null
      ? '...'
      : characters.filter((character) => character.archivedAt == null).length;
  return (
    <Badge
      icon={<Icon icon={HatGlasses} />}
      onClick={() => toggleChild({ type: 'CHARACTERS', spaceId })}
    >
      <FormattedMessage defaultMessage="{count} characters" values={{ count }} />
    </Badge>
  );
};
