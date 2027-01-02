import { Badge } from '@boluo/ui/Badge';
import { ChoiceField } from '@boluo/ui/Field';
import { TextInput } from '@boluo/ui/TextInput';
import type { FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';

interface Props {
  query: string;
  onQueryChange: (query: string) => void;
  searchLabel: string;
  tags: readonly string[];
  selectedTag: string | null;
  onSelectTag: (tag: string | null) => void;
  hasArchived: boolean;
  includesArchived: boolean;
  onIncludesArchivedChange: (includesArchived: boolean) => void;
}

export const DocumentListFilter: FC<Props> = ({
  query,
  onQueryChange,
  searchLabel,
  tags,
  selectedTag,
  onSelectTag,
  hasArchived,
  includesArchived,
  onIncludesArchivedChange,
}) => {
  const intl = useIntl();

  return (
    <div className="flex flex-col gap-2">
      <TextInput
        small
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        aria-label={searchLabel}
        placeholder={intl.formatMessage({
          defaultMessage: 'Search by title, tag, or keyword…',
        })}
        className="w-full"
      />
      {tags.length > 0 && (
        <div
          role="group"
          aria-label={intl.formatMessage({ defaultMessage: 'Filter by tag' })}
          className="-m-1 flex max-h-24 flex-wrap gap-1 overflow-y-auto p-1"
        >
          <Badge on={selectedTag === null} onClick={() => onSelectTag(null)} className="px-1.5">
            <FormattedMessage defaultMessage="All" />
          </Badge>
          {tags.map((option) => (
            <Badge
              key={option}
              on={option === selectedTag}
              onClick={() => onSelectTag(option === selectedTag ? null : option)}
              className="max-w-full px-1.5"
            >
              <span className="truncate">{option}</span>
            </Badge>
          ))}
        </div>
      )}
      {hasArchived && (
        <ChoiceField
          small
          className="self-start select-none"
          label={<FormattedMessage defaultMessage="Show archived" />}
        >
          {(control) => (
            <input
              {...control}
              type="checkbox"
              checked={includesArchived}
              onChange={(event) => onIncludesArchivedChange(event.target.checked)}
            />
          )}
        </ChoiceField>
      )}
    </div>
  );
};
