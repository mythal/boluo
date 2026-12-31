import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';

interface Props {
  isEditing: boolean;
}

/** Sits where a sent message has its time. */
export const DraftLabel: FC<Props> = ({ isEditing }) => (
  <span className="DraftLabel text-text-muted border-text-muted/70 absolute top-1.5 right-2 rounded-sm border border-dashed px-1 font-sans text-xs/4 select-none supports-[text-box:trim-both_cap_alphabetic]:py-1 supports-[text-box:trim-both_cap_alphabetic]:[text-box:trim-both_cap_alphabetic]">
    {isEditing ? (
      <FormattedMessage defaultMessage="Editing" />
    ) : (
      <FormattedMessage defaultMessage="Draft" />
    )}
  </span>
);
