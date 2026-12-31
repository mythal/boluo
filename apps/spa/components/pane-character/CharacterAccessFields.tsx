import type { AccessPolicy } from '@boluo/api';
import type { ComponentProps, FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { AccessFields } from '../access/AccessFields';

const AccessPolicyDescription: FC<{ policy: AccessPolicy }> = ({ policy }) => {
  switch (policy) {
    case 'PUBLIC':
      return (
        <FormattedMessage defaultMessage="Visible to everyone with access. Only the owner, game masters, and space managers can edit it." />
      );
    case 'COLLABORATIVE':
      return (
        <FormattedMessage defaultMessage="Visible to everyone with access. Every member in scope can edit and portray it." />
      );
    case 'PERSONAL':
      return <FormattedMessage defaultMessage="Only the owner can view, edit, and portray it." />;
    case 'SECRET':
      return (
        <FormattedMessage defaultMessage="Only the owner and game masters can view, edit, and portray it." />
      );
    case 'GAME_MASTER':
      return (
        <FormattedMessage defaultMessage="Only game masters can view, edit, and portray it." />
      );
  }
};

type Props = Omit<ComponentProps<typeof AccessFields>, 'policyDescription'>;

export const CharacterAccessFields: FC<Props> = (props) => (
  <AccessFields
    {...props}
    policyDescription={<AccessPolicyDescription policy={props.accessPolicy} />}
  />
);
