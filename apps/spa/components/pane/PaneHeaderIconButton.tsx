import Icon from '@boluo/ui/Icon';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { Tooltip } from '@boluo/ui/Tooltip';
import type { ComponentType, FC, SVGProps } from 'react';

interface Props {
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  label: string;
  onClick: () => void;
}

export const PaneHeaderIconButton: FC<Props> = ({ icon, label, onClick }) => (
  <Tooltip content={label}>
    <PaneHeaderButton size="small" onClick={onClick} aria-label={label}>
      <Icon icon={icon} className="h-3.5 w-3.5" />
    </PaneHeaderButton>
  </Tooltip>
);
