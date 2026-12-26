import List from '@boluo/icons/List';
import UserPlus from '@boluo/icons/UserPlus';
import Users from '@boluo/icons/Users';
import { type FC, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useMySpaceMember } from '@boluo/hooks/useQueryMySpaceMember';
import { useQuerySpace } from '@boluo/hooks/useQuerySpace';
import { type TabItem, TabList, TabPanel, Tabs } from '@boluo/ui/Tabs';
import { InviteSpaceMember } from '../InviteSpaceMember';
import { PaneBox } from '../PaneBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { SpaceMemberListTab } from './SpaceMemberListTab';

interface Props {
  spaceId: string;
}

type MembersTab = 'LIST' | 'INVITATION';

const MEMBERS_TABS: readonly TabItem<MembersTab>[] = [
  { id: 'LIST', label: <FormattedMessage defaultMessage="List" />, icon: <List /> },
  {
    id: 'INVITATION',
    label: <FormattedMessage defaultMessage="Invitation" />,
    icon: <UserPlus />,
  },
];

export const PaneSpaceMembers: FC<Props> = ({ spaceId }) => {
  const intl = useIntl();
  const { data: space } = useQuerySpace(spaceId);
  const [tab, setTab] = useState<MembersTab>('LIST');
  const { data: mySpaceMember } = useMySpaceMember(spaceId);
  const title = (
    <FormattedMessage
      defaultMessage='Members of "{spaceName}" Space'
      values={{ spaceName: space?.name ?? '...' }}
    />
  );
  if (mySpaceMember?.isAdmin !== true) {
    return (
      <PaneBox header={<PaneHeaderBox icon={<Users />}>{title}</PaneHeaderBox>}>
        <SpaceMemberListTab spaceId={spaceId} spaceOwnerId={space?.ownerId} />
      </PaneBox>
    );
  }

  return (
    <Tabs value={tab} onChange={setTab}>
      <PaneBox
        header={
          <PaneHeaderBox
            icon={<Users />}
            subheader={
              <TabList
                items={MEMBERS_TABS}
                inset="pane"
                aria-label={intl.formatMessage({ defaultMessage: 'Members' })}
              />
            }
          >
            {title}
          </PaneHeaderBox>
        }
      >
        <TabPanel value="LIST" unmountWhenInactive>
          <SpaceMemberListTab spaceId={spaceId} spaceOwnerId={space?.ownerId} />
        </TabPanel>
        <TabPanel value="INVITATION" unmountWhenInactive>
          <div className="p-pane">
            <InviteSpaceMember spaceId={spaceId} />
          </div>
        </TabPanel>
      </PaneBox>
    </Tabs>
  );
};

export default PaneSpaceMembers;
