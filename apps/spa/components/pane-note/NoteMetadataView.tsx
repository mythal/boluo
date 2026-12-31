import type { DocumentMetadata } from '@boluo/api';
import { Badge } from '@boluo/ui/Badge';
import type { FC, ReactNode } from 'react';
import { FormattedMessage } from 'react-intl';
import { NoteTitle } from '../notes/NoteTitle';

const Labels: FC<{ name: ReactNode; labels: readonly string[] }> = ({ name, labels }) =>
  labels.length > 0 && (
    <div className="flex gap-2 text-sm">
      <dt className="text-text-secondary shrink-0">{name}</dt>
      <dd className="flex min-w-0 flex-wrap gap-1.5">
        {labels.map((label) => (
          <Badge key={label} className="max-w-full">
            <span className="truncate">{label}</span>
          </Badge>
        ))}
      </dd>
    </div>
  );

export const NoteMetadataView: FC<{ note: DocumentMetadata }> = ({ note }) => (
  <div className="space-y-2">
    <h2 className="text-lg font-bold wrap-break-word">
      <NoteTitle title={note.title} />
    </h2>
    <dl className="space-y-2">
      <Labels name={<FormattedMessage defaultMessage="Keywords" />} labels={note.keywords} />
      <Labels name={<FormattedMessage defaultMessage="Tags" />} labels={note.tags} />
    </dl>
  </div>
);
