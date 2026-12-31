import FileDown from '@boluo/icons/FileDown';
import { Button } from '@boluo/ui/Button';
import type { FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { downloadNote } from '../../notes/export';

interface Props {
  title: string;
  readText: () => string;
}

export const ExportNoteButton: FC<Props> = ({ title, readText }) => {
  const intl = useIntl();
  const untitled = intl.formatMessage({ defaultMessage: 'Untitled' });
  return (
    <Button small onClick={() => downloadNote(title, untitled, readText())}>
      <FileDown />
      <FormattedMessage defaultMessage="Export as text" />
    </Button>
  );
};
