import { useNameColorMapper } from '../state/colorVision';
import type { ByTheme } from '@boluo/color';
import ChevronDown from '@boluo/icons/ChevronDown';
import { classifyLightOrDark } from '@boluo/theme';
import { selectSurfaceClassName } from '@boluo/ui/Select';
import clsx from 'clsx';
import { type FC } from 'react';
import { useResolvedTheme } from '../hooks/useResolvedTheme';
import { NamePreview } from './NamePreview';

interface Props {
  id: string;
  'aria-describedby'?: string;
  editorId: string;
  name: string;
  colors: ByTheme<string>;
  isOpen: boolean;
  onToggle: () => void;
}

export const ColorEditorToggle: FC<Props> = ({
  editorId,
  name,
  colors,
  isOpen,
  onToggle,
  ...control
}) => {
  const theme = useResolvedTheme();
  const mapNameColor = useNameColorMapper();
  const color = colors[classifyLightOrDark(theme)];
  return (
    <button
      {...control}
      type="button"
      aria-expanded={isOpen}
      aria-controls={isOpen ? editorId : undefined}
      onClick={onToggle}
      className={clsx(
        'flex w-full cursor-pointer items-center gap-2 rounded-sm border px-2 py-1 text-left',
        selectSurfaceClassName,
      )}
    >
      <span
        aria-hidden
        className="border-border-subtle h-4 w-4 shrink-0 rounded-xs border"
        style={{ backgroundColor: mapNameColor(color) }}
      />
      <NamePreview name={name} color={color} theme={theme} />
      <ChevronDown
        aria-hidden
        className={clsx(
          'ml-auto shrink-0 transition-transform duration-100',
          isOpen && 'rotate-180',
        )}
      />
    </button>
  );
};
