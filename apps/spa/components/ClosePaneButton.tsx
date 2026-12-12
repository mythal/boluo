import X from '@boluo/icons/X';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { useIntl } from 'react-intl';
import { usePaneFrame } from './pane/PaneFrameContext';
import { PaneTooltip } from './pane/PaneTooltip';

export const ClosePaneButton = () => {
  const intl = useIntl();
  const { onClose } = usePaneFrame();
  if (!onClose) return null;

  const label = intl.formatMessage({ defaultMessage: 'Close the pane' });

  return (
    <PaneTooltip label={label}>
      <PaneHeaderButton aria-label={label} onClick={onClose}>
        <X />
      </PaneHeaderButton>
    </PaneTooltip>
  );
};
