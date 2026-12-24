import { type FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useFloating, offset, flip, shift, autoUpdate } from '@floating-ui/react';
import clsx from 'clsx';
import { TooltipBox } from './TooltipBox';
import { useCopyText } from './hooks/useCopyText';
import { useFloatingSetters } from './hooks/useFloatingSetters';

interface Props {
  text: string;
  className?: string;
}

export const CopyableCode: FC<Props> = ({ text, className }) => {
  const intl = useIntl();
  const { copied: showCopied, copy } = useCopyText();

  const { refs, floatingStyles } = useFloating({
    open: showCopied,
    placement: 'top',
    middleware: [offset(8), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);

  const title = intl.formatMessage({ defaultMessage: 'Click to copy' });
  return (
    <>
      <code
        ref={setReference}
        className={clsx(
          'bg-surface-muted border-border-default hover:border-border-strong cursor-pointer rounded-sm border not-italic shadow-xs',
          'active:relative active:top-px active:shadow-none',
          className,
        )}
        role="button"
        title={title}
        onClick={() => {
          void copy(text);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            void copy(text);
          }
        }}
        tabIndex={0}
      >
        {text}
      </code>
      <TooltipBox defaultStyle show={showCopied} ref={setFloating} style={floatingStyles}>
        <FormattedMessage defaultMessage="Copied" />
      </TooltipBox>
    </>
  );
};
