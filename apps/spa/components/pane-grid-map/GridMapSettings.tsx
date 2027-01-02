import type { DocumentMetadata } from '@boluo/api';
import X from '@boluo/icons/X';
import { Button } from '@boluo/ui/Button';
import Icon from '@boluo/ui/Icon';
import type { FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useDocumentMutations } from '../../documents/useDocumentMutations';
import { AccessSummary } from '../access/AccessFields';
import { DocumentAccessForm } from '../documents/DocumentAccessForm';
import { DocumentLabelsList, DocumentMetadataLabels } from '../documents/DocumentLabelsField';
import { DocumentTitleField } from '../documents/DocumentTitleField';

interface Props {
  document: DocumentMetadata;
  canEdit: boolean;
  onClose: () => void;
}

export const GridMapSettings: FC<Props> = ({ document, canEdit, onClose }) => {
  const intl = useIntl();
  const { edit } = useDocumentMutations(document);

  return (
    <section className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">
          {canEdit ? (
            <FormattedMessage defaultMessage="Map settings" />
          ) : (
            <FormattedMessage defaultMessage="Map details" />
          )}
        </h2>
        <Button small onClick={onClose}>
          <Icon icon={X} />
          <FormattedMessage defaultMessage="Close" />
        </Button>
      </div>

      {canEdit ? (
        <div className="space-y-4">
          <DocumentTitleField
            small
            title={document.title}
            edit={edit}
            allowEmpty={false}
            hideLabel={false}
            label={<FormattedMessage defaultMessage="Map name" />}
            placeholder={intl.formatMessage({ defaultMessage: 'Map name' })}
            kind="GRID_MAP"
          />
          <DocumentMetadataLabels document={document} edit={edit} />
          <div className="border-border-subtle border-t pt-4">
            <DocumentAccessForm document={document} edit={edit} />
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <h3 className="text-base font-semibold wrap-break-word">{document.title}</h3>
          <DocumentLabelsList document={document} />
          <AccessSummary
            spaceId={document.spaceId}
            accessPolicy={document.accessPolicy}
            accessChannelId={document.accessChannelId}
          />
        </div>
      )}
    </section>
  );
};
