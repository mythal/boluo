import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import Settings from '@boluo/icons/Settings';
import UserIcon from '@boluo/icons/User';
import { useAtom, useAtomValue } from 'jotai';
import { type FC, useCallback } from 'react';
import { FormattedMessage } from 'react-intl';
import { Button } from '@boluo/ui/Button';
import { ButtonWithLamp } from '@boluo/ui/ButtonWithLamp';
import { type ChildrenProps } from '@boluo/types';
import { useOpenPane } from '../../hooks/useOpenPane';
import { devMode as devModeAtom } from '../../state/dev.atoms';
import { PaneBox } from '../PaneBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { EneterSendField } from './EnterSendField';
import { LogoutButton } from './LogoutButton';
import { LocaleSelect } from './LocaleSelect';
import { ThemeSelect } from './ThemeSelect';
import { type User } from '@boluo/api';
import { EditDefaultColor } from './EditDefaultColor';
import { Field } from '@boluo/ui/Field';
import { FieldHint } from '@boluo/ui/Field';
import { isProfileOpenAtom } from '../sidebar/SidebarUserOperations';
import { CustomThemeOverridesField } from './CustomThemeOverridesField';

const SectionTitle: FC<ChildrenProps> = ({ children }) => (
  <h3 className="mb-2 font-bold">{children}</h3>
);

const LanguageField = () => (
  <Field label={<FormattedMessage defaultMessage="Language" />}>
    {({ id }) => <LocaleSelect id={id} />}
  </Field>
);

const ThemeField = () => (
  <Field label={<FormattedMessage defaultMessage="Theme" />}>
    {({ id }) => <ThemeSelect id={id} />}
  </Field>
);

interface LogoutFieldProps {
  currentUser: User;
  onToggleProfile: () => void;
  profilePaneActive: boolean;
}

const LogoutField: FC<LogoutFieldProps> = ({ currentUser, onToggleProfile, profilePaneActive }) => {
  return (
    <div className="flex flex-col justify-between gap-4 select-none @md:flex-row @md:items-center">
      <div className="text-lg">
        {currentUser.nickname} <span className="text-sm">({currentUser.username})</span>
      </div>
      <div className="flex flex-none gap-2">
        <Button onClick={onToggleProfile} active={profilePaneActive}>
          <UserIcon />
          <span>
            <FormattedMessage defaultMessage="Profile" />
          </span>
        </Button>
        <LogoutButton />
      </div>
    </div>
  );
};

interface AccountFieldsProps {
  currentUser: User;
  onToggleProfile: () => void;
  profilePaneActive: boolean;
}

const AccountFields: FC<AccountFieldsProps> = ({
  currentUser,
  onToggleProfile,
  profilePaneActive,
}) => {
  return (
    <div className="flex flex-col gap-4">
      <SectionTitle>
        <FormattedMessage defaultMessage="Account" />
      </SectionTitle>

      <LogoutField
        currentUser={currentUser}
        onToggleProfile={onToggleProfile}
        profilePaneActive={profilePaneActive}
      />
    </div>
  );
};

export const PaneSettings: FC = () => {
  const { data: currentUser } = useQueryCurrentUser();
  const [devMode, setDevMode] = useAtom(devModeAtom);
  const isProfileOpen = useAtomValue(isProfileOpenAtom);
  const openPane = useOpenPane();
  const handleToggleProfile = useCallback(() => {
    if (!currentUser) return;
    openPane({ type: 'PROFILE', userId: currentUser.id }, 'auto', { toggle: true });
  }, [currentUser, openPane]);
  const profilePaneActive = currentUser ? isProfileOpen(currentUser.id) : false;
  return (
    <PaneBox
      header={
        <PaneHeaderBox icon={<Settings />}>
          <FormattedMessage defaultMessage="Settings" />
        </PaneHeaderBox>
      }
    >
      <div className="p-pane flex max-w-lg min-w-[18rem] flex-col gap-16">
        <div className="flex flex-col gap-4">
          <SectionTitle>
            <FormattedMessage defaultMessage="Interface" />
          </SectionTitle>
          <LanguageField />
          <ThemeField />
          {currentUser && <EneterSendField />}
          {/* {currentUser && <ExpandDiceField />} */}
        </div>
        {currentUser && (
          <>
            <AccountFields
              currentUser={currentUser}
              onToggleProfile={handleToggleProfile}
              profilePaneActive={profilePaneActive}
            />

            <EditDefaultColor currentUser={currentUser} />
          </>
        )}
        <div className="flex flex-col gap-4">
          <SectionTitle>
            <FormattedMessage defaultMessage="Customization" />
          </SectionTitle>
          <CustomThemeOverridesField />
        </div>
        <div>
          <SectionTitle>
            <FormattedMessage defaultMessage="Developer Options" />
          </SectionTitle>
          <div>
            <div className="py-2">
              <FieldHint>
                <FormattedMessage defaultMessage="Enable this if you want to debug or develop features." />
              </FieldHint>
            </div>
            <ButtonWithLamp on={devMode} onClick={() => setDevMode(!devMode)}>
              <FormattedMessage defaultMessage="Dev Mode" />
            </ButtonWithLamp>
          </div>
        </div>
      </div>
    </PaneBox>
  );
};

export default PaneSettings;
