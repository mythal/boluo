import type { ResourceAccess } from '@boluo/api';
import { FieldError } from '@boluo/ui/Field';
import type { FC } from 'react';
import { FormattedMessage } from 'react-intl';
import type { useAccessOptions } from '../../access/useResourceAccess';
import { AccessFields } from '../access/AccessFields';
import { RetryButton } from '../RetryButton';
import { NoteAccessPolicyDescription } from './NoteAccessPolicyDescription';

interface Props {
  access: ResourceAccess;
  options: ReturnType<typeof useAccessOptions>;
  /** The user could not edit the note with this access, and the server would refuse it. */
  isLockedOut: boolean;
  disabled: boolean;
  onChange: (access: ResourceAccess) => void;
}

export const NoteAccessFields: FC<Props> = ({
  access,
  options,
  isLockedOut,
  disabled,
  onChange,
}) => (
  <div className="space-y-2">
    <AccessFields
      channels={options.channels}
      isLoading={options.isLoading || options.error != null}
      accessPolicy={access.accessPolicy}
      accessChannelId={access.accessChannelId}
      disabled={disabled}
      policyDescription={<NoteAccessPolicyDescription policy={access.accessPolicy} />}
      onAccessPolicyChange={(accessPolicy) => onChange({ ...access, accessPolicy })}
      onAccessChannelIdChange={(accessChannelId) => onChange({ ...access, accessChannelId })}
    />
    {options.error != null && (
      <FieldError small>
        <FormattedMessage defaultMessage="Could not load access options." />{' '}
        <RetryButton isRetrying={options.isRetrying} onRetry={() => void options.retry()} />
      </FieldError>
    )}
    {isLockedOut && (
      <FieldError small>
        <FormattedMessage defaultMessage="You won’t be able to edit this note with this access. Choose another." />
      </FieldError>
    )}
  </div>
);
