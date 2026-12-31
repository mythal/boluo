import type { AccessPolicy, ChannelWithMaybeMember, ResourceAccess } from '@boluo/api';
import { useQueryChannelList } from '@boluo/hooks/useQueryChannelList';
import { Field } from '@boluo/ui/Field';
import { Select } from '@boluo/ui/Select';
import type { FC, ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';

const policies: AccessPolicy[] = ['PUBLIC', 'COLLABORATIVE', 'PERSONAL', 'SECRET', 'GAME_MASTER'];

const useAccessPolicyLabels = (): Record<AccessPolicy, string> => {
  const intl = useIntl();
  return {
    PUBLIC: intl.formatMessage({ defaultMessage: 'Public' }),
    COLLABORATIVE: intl.formatMessage({ defaultMessage: 'Collaborative' }),
    PERSONAL: intl.formatMessage({ defaultMessage: 'Personal' }),
    SECRET: intl.formatMessage({ defaultMessage: 'Secret' }),
    GAME_MASTER: intl.formatMessage({ defaultMessage: 'Game masters' }),
  };
};

interface Props {
  channels: ChannelWithMaybeMember[] | undefined;
  isLoading: boolean;
  accessPolicy: AccessPolicy;
  accessChannelId: string | null;
  disabled: boolean;
  /** What the chosen policy means for this kind of resource. */
  policyDescription: ReactNode;
  /** Such access cannot be chosen. Without this, the caller has to say what is wrong with it. */
  locksOut?: (access: ResourceAccess) => boolean;
  onAccessPolicyChange: (policy: AccessPolicy) => void;
  onAccessChannelIdChange: (channelId: string | null) => void;
}

export const AccessFields: FC<Props> = ({
  channels,
  isLoading,
  accessPolicy,
  accessChannelId,
  disabled,
  policyDescription,
  locksOut = () => false,
  onAccessPolicyChange,
  onAccessChannelIdChange,
}) => {
  const intl = useIntl();
  const policyLabels = useAccessPolicyLabels();

  return (
    <fieldset className="space-y-3" disabled={disabled}>
      <legend className="text-text-secondary mb-3 text-sm font-medium">
        <FormattedMessage defaultMessage="Access and permissions" />
      </legend>
      <div className="grid gap-3 @md:grid-cols-2">
        <Field
          small
          label={<FormattedMessage defaultMessage="Permission" />}
          hint={policyDescription}
        >
          {(control) => (
            <Select
              {...control}
              value={accessPolicy}
              disabled={disabled || isLoading}
              onChange={(event) => onAccessPolicyChange(event.target.value as AccessPolicy)}
            >
              {policies.map((policy) => (
                <option
                  key={policy}
                  value={policy}
                  disabled={locksOut({ accessPolicy: policy, accessChannelId })}
                >
                  {policyLabels[policy]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field
          small
          label={<FormattedMessage defaultMessage="Access scope" />}
          hint={
            <FormattedMessage defaultMessage="A channel scope uses membership and game-master status from that channel." />
          }
        >
          {(control) => (
            <Select
              {...control}
              value={accessChannelId ?? ''}
              disabled={disabled || isLoading}
              onChange={(event) => onAccessChannelIdChange(event.target.value || null)}
            >
              <option value="" disabled={locksOut({ accessPolicy, accessChannelId: null })}>
                {intl.formatMessage({ defaultMessage: 'Entire space' })}
              </option>
              {accessChannelId != null &&
                !channels?.some(({ channel }) => channel.id === accessChannelId) && (
                  <option value={accessChannelId}>
                    {intl.formatMessage({ defaultMessage: 'Restricted to a channel' })}
                  </option>
                )}
              {channels?.map(({ channel }) => (
                <option
                  key={channel.id}
                  value={channel.id}
                  disabled={locksOut({ accessPolicy, accessChannelId: channel.id })}
                >
                  {channel.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
    </fieldset>
  );
};

export const AccessSummary: FC<{
  spaceId: string;
  accessPolicy: AccessPolicy;
  accessChannelId: string | null;
}> = ({ spaceId, accessPolicy, accessChannelId }) => {
  const labels = useAccessPolicyLabels();

  return (
    <div className="text-text-muted flex flex-wrap items-center gap-x-1 text-xs">
      <span>{labels[accessPolicy]}</span>
      <span aria-hidden>·</span>
      {accessChannelId == null ? (
        <FormattedMessage defaultMessage="Entire space" />
      ) : (
        <AccessChannelSummary spaceId={spaceId} accessChannelId={accessChannelId} />
      )}
    </div>
  );
};

const AccessChannelSummary: FC<{ spaceId: string; accessChannelId: string }> = ({
  spaceId,
  accessChannelId,
}) => {
  const { data: channels } = useQueryChannelList(spaceId);
  const channel = channels?.find(({ channel }) => channel.id === accessChannelId)?.channel;
  return channel == null ? (
    <FormattedMessage defaultMessage="Restricted to a channel" />
  ) : (
    <FormattedMessage defaultMessage="Channel: {channel}" values={{ channel: channel.name }} />
  );
};
