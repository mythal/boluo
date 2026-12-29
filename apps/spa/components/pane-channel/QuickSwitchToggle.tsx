import Drama from '@boluo/icons/Drama';
import { Button } from '@boluo/ui/Button';
import { LampSwitch } from '@boluo/ui/LampSwitch';
import { Tooltip } from '@boluo/ui/Tooltip';
import { useAtom } from 'jotai';
import type { FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { quickSwitchEnabledAtom } from '../../state/name-help';
import { QuickSwitchDescription } from '../compose/QuickSwitchDescription';

export const QuickSwitchToggle: FC = () => {
  const intl = useIntl();
  const [enabled, setEnabled] = useAtom(quickSwitchEnabledAtom);
  return (
    <Tooltip content={<QuickSwitchDescription />} placement="top-end" showsOnTouch>
      <Button
        small
        on={enabled}
        aria-label={intl.formatMessage({ defaultMessage: 'Quick switch' })}
        onClick={() => setEnabled(!enabled)}
        className="relative"
      >
        <Drama />
        <FormattedMessage
          defaultMessage="Quick"
          description="Short label of the button that turns quick switch on or off"
        />
        <LampSwitch isOn={enabled} />
      </Button>
    </Tooltip>
  );
};
