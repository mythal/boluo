import { autoUpdate, useFloating } from '@floating-ui/react';
import { FormattedMessage } from 'react-intl';
import { floatingMiddleware } from '../floatingPosition';
import { TooltipBox } from '../TooltipBox';
import { useCopyText } from './useCopyText';
import { useFloatingSetters } from './useFloatingSetters';

export const useCopiedTooltip = () => {
  const { copied, copy } = useCopyText();
  const { refs, floatingStyles } = useFloating({
    open: copied,
    placement: 'top',
    middleware: floatingMiddleware(),
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  const copiedTooltip = (
    <TooltipBox show={copied} ref={setFloating} style={floatingStyles} role="status">
      <FormattedMessage defaultMessage="Copied" />
    </TooltipBox>
  );
  return { copy, setReference, copiedTooltip };
};
