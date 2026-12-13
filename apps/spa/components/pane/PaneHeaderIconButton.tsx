import Icon from '@boluo/ui/Icon';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import type { ComponentType, FC, SVGProps } from 'react';
import { PaneTooltip } from './PaneTooltip';

interface Props {
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  label: string;
  onClick: () => void;
}

export const PaneHeaderIconButton: FC<Props> = ({ icon, label, onClick }) => (
  <PaneTooltip label={label}>
    <PaneHeaderButton size="small" onClick={onClick} aria-label={label}>
      <Icon icon={icon} className="h-3.5 w-3.5" />
    </PaneHeaderButton>
  </PaneTooltip>
);
