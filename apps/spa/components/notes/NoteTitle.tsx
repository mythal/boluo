import type { FC } from 'react';
import { FormattedMessage } from 'react-intl';

export const NoteTitle: FC<{ title: string }> = ({ title }) =>
  title === '' ? <FormattedMessage defaultMessage="Untitled" /> : title;
