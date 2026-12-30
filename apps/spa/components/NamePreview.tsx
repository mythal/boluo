import { useNameColorMapper } from '../state/colorVision';
import type { ResolvedTheme } from '@boluo/types';
import {
  getInGameColors,
  getNameColorPresentation,
  nameContrastPlateClassName,
} from '@boluo/ui/chat/NameBox';
import clsx from 'clsx';
import { type FC } from 'react';

interface Props {
  name: string;
  color: string;
  theme: ResolvedTheme;
  hasBox?: boolean;
  showOriginalColors?: boolean;
}

/** Has the colors of a name in an in-game message, also for a theme that is not in use. */
export const NamePreview: FC<Props> = ({
  name,
  color,
  theme,
  hasBox = false,
  showOriginalColors = false,
}) => {
  const mapNameColor = useNameColorMapper();
  const presentation = getNameColorPresentation(
    showOriginalColors ? color : mapNameColor(color),
    theme,
    {
      type: 'name-box',
      inGame: true,
    },
  );
  const hasPlate = presentation.useContrastPlate;
  return (
    <span
      className={clsx(
        'min-w-0 truncate rounded-sm font-bold',
        (hasBox || hasPlate) && 'px-1.5',
        hasPlate && nameContrastPlateClassName,
      )}
      style={{
        color: presentation.color,
        backgroundColor: hasBox && !hasPlate ? getInGameColors(theme).nameBox : undefined,
      }}
    >
      {name}
    </span>
  );
};
