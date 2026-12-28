import EllipsisVertical from '@boluo/icons/EllipsisVertical';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { Tooltip } from '@boluo/ui/Tooltip';
import { type FC, type ReactNode } from 'react';
import { useIntl } from 'react-intl';

interface Props {
  on: boolean;
  toggle: () => void;
  indicator?: ReactNode;
}

export const PaneHeaderMoreButton: FC<Props> = ({ on, toggle, indicator }) => {
  const intl = useIntl();
  const label = intl.formatMessage({ defaultMessage: 'More' });

  return (
    <Tooltip content={label} className="PaneHeaderMoreButton inline-flex">
      <PaneHeaderButton onClick={toggle} active={on} className="relative" aria-label={label}>
        <EllipsisVertical
          className={`transition-transform duration-100 ${on ? 'rotate-0' : 'rotate-90'}`}
        />
        {indicator}
      </PaneHeaderButton>
    </Tooltip>
  );
};
