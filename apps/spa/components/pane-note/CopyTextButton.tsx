import ClipboardCopy from '@boluo/icons/ClipboardCopy';
import { Button } from '@boluo/ui/Button';
import { useCopyText } from '@boluo/ui/hooks/useCopyText';
import type { FC } from 'react';
import { FormattedMessage } from 'react-intl';

export const CopyTextButton: FC<{ readText: () => string }> = ({ readText }) => {
  const { copied, failed, copy } = useCopyText();
  return (
    <Button small onClick={() => void copy(readText())}>
      <ClipboardCopy />
      <span aria-live="polite">
        {copied ? (
          <FormattedMessage defaultMessage="Copied" />
        ) : failed ? (
          <FormattedMessage defaultMessage="Failed to copy" />
        ) : (
          <FormattedMessage defaultMessage="Copy text" />
        )}
      </span>
    </Button>
  );
};
