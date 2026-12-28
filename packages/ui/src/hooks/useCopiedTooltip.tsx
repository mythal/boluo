import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/react';
import { FormattedMessage } from 'react-intl';
import { TooltipBox } from '../TooltipBox';
import { useCopyText } from './useCopyText';
import { useFloatingSetters } from './useFloatingSetters';

export const useCopiedTooltip = () => {
  const { copied, copy } = useCopyText();
  const { refs, floatingStyles } = useFloating({
    open: copied,
    placement: 'top',
    middleware: [offset(6), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  const copiedTooltip = (
    <TooltipBox defaultStyle show={copied} ref={setFloating} style={floatingStyles} role="status">
      <FormattedMessage defaultMessage="Copied" />
    </TooltipBox>
  );
  return { copy, setReference, copiedTooltip };
};
