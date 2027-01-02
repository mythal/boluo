import type { AccessPolicy } from '@boluo/api';
import type { FC } from 'react';
import { FormattedMessage } from 'react-intl';

export const DocumentAccessPolicyDescription: FC<{ policy: AccessPolicy }> = ({ policy }) => {
  switch (policy) {
    case 'PUBLIC':
      return (
        <FormattedMessage defaultMessage="Everyone in scope can view. Only the creator, game masters, and space managers can edit." />
      );
    case 'COLLABORATIVE':
      return (
        <FormattedMessage defaultMessage="Everyone in scope can view, and all members can edit." />
      );
    case 'PERSONAL':
      return <FormattedMessage defaultMessage="Only the creator can view and edit." />;
    case 'SECRET':
      return (
        <FormattedMessage defaultMessage="Only the creator and game masters can view and edit." />
      );
    case 'GAME_MASTER':
      return <FormattedMessage defaultMessage="Only game masters can view and edit." />;
  }
};
