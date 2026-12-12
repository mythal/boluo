import GripVertical from '@boluo/icons/GripVertical';
import Maximize2 from '@boluo/icons/Maximize2';
import X from '@boluo/icons/X';
import Icon from '@boluo/ui/Icon';
import clsx from 'clsx';
import {
  type ComponentType,
  type CSSProperties,
  type FC,
  type MouseEvent,
  type PointerEvent,
  type Ref,
  type SVGProps,
} from 'react';
import { useIntl } from 'react-intl';
import type { PaneData } from '../../state/pane-specs';
import { PanePillContent } from './PanePillContent';
import { PaneTooltip } from './PaneTooltip';

const PillIconButton: FC<{
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  label: string;
  onClick: () => void;
}> = ({ icon, label, onClick }) => (
  <PaneTooltip label={label} placement="top">
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="text-text-muted hover:text-text-primary hover:bg-surface-interactive-hover inline-flex cursor-pointer items-center justify-center rounded-full p-1"
    >
      <Icon icon={icon} className="h-3.5 w-3.5" />
    </button>
  </PaneTooltip>
);

interface Props {
  ref?: Ref<HTMLDivElement>;
  pane: PaneData;
  expandLabel: string;
  style?: CSSProperties;
  className?: string;
  onPointerDown?: (event: PointerEvent<HTMLDivElement>) => void;
  onExpand: () => void;
  onClose: () => void;
}

export const CollapsedPanePill: FC<Props> = ({
  ref,
  pane,
  expandLabel,
  style,
  className,
  onPointerDown,
  onExpand,
  onClose,
}) => {
  const intl = useIntl();
  const closeLabel = intl.formatMessage({ defaultMessage: 'Close the pane' });

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!onPointerDown) return;
    if (!event.currentTarget.contains(event.target as Node)) return;
    if ((event.target as HTMLElement).closest('button')) return;
    onPointerDown(event);
  };

  const handleDoubleClick = (event: MouseEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.target as Node)) return;
    if ((event.target as HTMLElement).closest('button')) return;
    onExpand();
  };

  return (
    <div
      ref={ref}
      onPointerDown={onPointerDown ? handlePointerDown : undefined}
      onDoubleClick={handleDoubleClick}
      style={style}
      className={clsx(
        'CollapsedPanePill bg-pane-bg border-border-strong flex cursor-grab touch-none items-center gap-1.5 rounded-full border py-1 pr-1 pl-2 text-xs shadow-lg select-none active:cursor-grabbing',
        className,
      )}
    >
      <Icon icon={GripVertical} className="text-text-subtle h-3.5 w-3.5 shrink-0" />
      <PanePillContent pane={pane} />
      <div className="ml-0.5 inline-flex shrink-0 items-center">
        <PillIconButton icon={Maximize2} label={expandLabel} onClick={onExpand} />
        <PillIconButton icon={X} label={closeLabel} onClick={onClose} />
      </div>
    </div>
  );
};
