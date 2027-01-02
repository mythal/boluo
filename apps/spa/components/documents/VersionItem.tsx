import type { DocumentVersion } from '@boluo/api';
import clsx from 'clsx';
import type { FC } from 'react';
import { useIntl } from 'react-intl';
import { formatIntlDateTime } from '../../date';

interface Props {
  version: DocumentVersion;
  namedBy: string | undefined;
  isSelected: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export const VersionItem: FC<Props> = ({
  version,
  namedBy,
  isSelected,
  disabled = false,
  onSelect,
}) => {
  const intl = useIntl();
  const time = <time dateTime={version.created}>{formatIntlDateTime(intl, version.created)}</time>;
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={isSelected}
      onClick={onSelect}
      className={clsx(
        'focus-visible:ring-border-focus block w-full rounded border px-3 py-2 text-left text-sm focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
        isSelected
          ? 'bg-surface-interactive-active border-border-strong cursor-pointer'
          : 'bg-surface-default border-border-default hover:bg-surface-interactive-hover cursor-pointer',
      )}
    >
      {version.name === null ? (
        time
      ) : (
        <>
          <div className="font-bold wrap-anywhere">{version.name}</div>
          <div className="text-text-secondary text-xs">
            {time}
            {namedBy !== undefined && ` · ${namedBy}`}
          </div>
        </>
      )}
    </button>
  );
};
