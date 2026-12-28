import X from '@boluo/icons/X';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { Tooltip } from '@boluo/ui/Tooltip';
import { useIntl } from 'react-intl';
import { usePaneFrame } from './pane/PaneFrameContext';

export const ClosePaneButton = () => {
  const intl = useIntl();
  const { onClose } = usePaneFrame();
  if (!onClose) return null;

  const label = intl.formatMessage({ defaultMessage: 'Close the pane' });

  return (
    <Tooltip content={label}>
      <PaneHeaderButton aria-label={label} onClick={onClose}>
        <X />
      </PaneHeaderButton>
    </Tooltip>
  );
};
