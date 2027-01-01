import type { DocumentListItem } from '@boluo/api';
import clsx from 'clsx';
import { type FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { formatIntlDateTime, formatRelativeDateTime } from '../date';
import { lastModified } from '../documents/metadata';

interface Props {
  document: DocumentListItem;
  creatorName?: string;
  now: number;
  className?: string;
}

export const DocumentEditedTime: FC<Props> = ({ document, creatorName, now, className }) => {
  const intl = useIntl();
  const modified = lastModified(document);
  const tooltip = [
    `${intl.formatMessage({ defaultMessage: 'Edited at' })} ${formatIntlDateTime(intl, modified)}`,
    `${intl.formatMessage({ defaultMessage: 'Created at' })} ${formatIntlDateTime(intl, document.created)}`,
    document.archivedAt != null
      ? `${intl.formatMessage({ defaultMessage: 'Archived' })} ${formatIntlDateTime(intl, document.archivedAt)}`
      : null,
    creatorName != null
      ? intl.formatMessage({ defaultMessage: 'Created by {name}' }, { name: creatorName })
      : null,
  ]
    .filter((line): line is string => line != null)
    .join('\n');
  return (
    <time
      dateTime={modified}
      title={tooltip}
      className={clsx('text-xs whitespace-nowrap tabular-nums', className)}
    >
      <FormattedMessage
        defaultMessage="Edited {time}"
        values={{ time: formatRelativeDateTime(intl, modified, now) }}
      />
    </time>
  );
};
