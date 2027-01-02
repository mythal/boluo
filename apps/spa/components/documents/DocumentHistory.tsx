import type { DocumentVersion } from '@boluo/api';
import { useQuerySpaceMembers } from '@boluo/hooks/useQuerySpaceMembers';
import ArrowLeft from '@boluo/icons/ArrowLeft';
import X from '@boluo/icons/X';
import { Button } from '@boluo/ui/Button';
import { Failed } from '@boluo/ui/Failed';
import Icon from '@boluo/ui/Icon';
import { Loading } from '@boluo/ui/Loading';
import clsx from 'clsx';
import { type FC, Fragment, type ReactNode, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import type { DocumentRef } from '../../documents/transport';
import { useDocumentVersions } from '../../documents/useDocumentVersions';
import { blockingError } from '../../scopes/queryError';
import { VersionItem } from './VersionItem';

interface Props {
  document: DocumentRef;
  /** Null if the document cannot be edited. */
  nameForm: ReactNode;
  disabled?: boolean;
  renderPreview: (version: DocumentVersion) => ReactNode;
  onClose: () => void;
}

/** Shows the list next to the selected version, or one after the other where there is no room. */
export const DocumentHistory: FC<Props> = ({
  document,
  nameForm,
  disabled = false,
  renderPreview,
  onClose,
}) => {
  const query = useDocumentVersions(document);
  const { data: members } = useQuerySpaceMembers(document.spaceId);
  const [selectedSeq, setSelectedSeq] = useState<number | null>(null);
  const error = blockingError(query);
  const versions = query.data;
  const selected = versions?.find(({ seq }) => seq === selectedSeq);

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">
          <FormattedMessage defaultMessage="Version history" />
        </h2>
        <Button small disabled={disabled} onClick={onClose}>
          <Icon icon={X} />
          <FormattedMessage defaultMessage="Close" />
        </Button>
      </div>
      {error != null && (
        <Failed
          code={error.code}
          title={<FormattedMessage defaultMessage="The versions could not be loaded." />}
        />
      )}
      {versions == null && error == null && <Loading />}
      {versions != null && (
        <div className="grid items-start gap-4 @2xl:grid-cols-[15rem_minmax(0,1fr)]">
          <div className={clsx('space-y-3', selected && 'hidden @2xl:block')}>
            {nameForm}
            {versions.length === 0 ? (
              <p className="text-text-secondary text-sm">
                <FormattedMessage defaultMessage="No versions yet. Versions are saved automatically as you edit." />
              </p>
            ) : (
              <ul className="space-y-1.5">
                {versions.map((version) => (
                  <li key={version.seq}>
                    <VersionItem
                      version={version}
                      namedBy={
                        version.namedBy ? members?.[version.namedBy]?.user.nickname : undefined
                      }
                      isSelected={version.seq === selectedSeq}
                      disabled={disabled}
                      onSelect={() => setSelectedSeq(version.seq)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
          {selected && (
            <div className="space-y-3">
              <div className="@2xl:hidden">
                <Button small disabled={disabled} onClick={() => setSelectedSeq(null)}>
                  <Icon icon={ArrowLeft} />
                  <FormattedMessage defaultMessage="All versions" />
                </Button>
              </div>
              <Fragment key={selected.seq}>{renderPreview(selected)}</Fragment>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
