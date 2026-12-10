import EllipsisVertical from '@boluo/icons/EllipsisVertical';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { TooltipBox } from '@boluo/ui/TooltipBox';
import { useTooltip } from '@boluo/ui/hooks/useTooltip';
import { type FC, type ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';

interface Props {
  on: boolean;
  toggle: () => void;
  indicator?: ReactNode;
}

export const PaneHeaderMoreButton: FC<Props> = ({ on, toggle, indicator }) => {
  const intl = useIntl();
  const {
    showTooltip,
    setReference,
    setFloating,
    getFloatingProps,
    getReferenceProps,
    floatingStyles,
  } = useTooltip();

  return (
    <div className="PaneHeaderMoreButton inline-flex" ref={setReference} {...getReferenceProps()}>
      <PaneHeaderButton
        onClick={toggle}
        active={on}
        className="relative"
        aria-label={intl.formatMessage({ defaultMessage: 'More' })}
      >
        <EllipsisVertical
          className={`transition-transform duration-100 ${on ? 'rotate-0' : 'rotate-90'}`}
        />
        {indicator}
      </PaneHeaderButton>
      <TooltipBox
        show={showTooltip}
        ref={setFloating}
        style={floatingStyles}
        {...getFloatingProps()}
        defaultStyle
      >
        <FormattedMessage defaultMessage="More" />
      </TooltipBox>
    </div>
  );
};
