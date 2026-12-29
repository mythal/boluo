import { type FC } from 'react';
import { useIntl } from 'react-intl';
import clsx from 'clsx';
import { useCopiedTooltip } from './hooks/useCopiedTooltip';

interface Props {
  text: string;
  className?: string;
}

export const CopyableCode: FC<Props> = ({ text, className }) => {
  const intl = useIntl();
  const { copy, setReference, copiedTooltip } = useCopiedTooltip();

  const title = intl.formatMessage({ defaultMessage: 'Click to copy' });
  return (
    <>
      <code
        ref={setReference}
        className={clsx(
          'bg-surface-muted border-border-default hover:border-border-strong cursor-pointer rounded-sm border not-italic shadow-xs',
          'active:bg-surface-interactive-active active:shadow-none',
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
      {copiedTooltip}
    </>
  );
};
