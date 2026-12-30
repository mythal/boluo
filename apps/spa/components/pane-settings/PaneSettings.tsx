import { ColorVisionFields } from './ColorVisionFields';
import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import Settings from '@boluo/icons/Settings';
import { ChoiceField } from '@boluo/ui/Field';
import { useAtom } from 'jotai';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { devMode as devModeAtom } from '../../state/dev.atoms';
import { PaneBox } from '../PaneBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { AccountRow } from './AccountRow';
import { CustomCssField } from './CustomCssField';
import { EditDefaultColor } from './EditDefaultColor';
import { HanMatchingField } from './HanMatchingField';
import { InGameKeyField } from './InGameKeyField';
import { LocaleSelect } from './LocaleSelect';
import { MessageDisplayFields } from './MessageDisplayFields';
import { SendKeyField } from './SendKeyField';
import { SettingsRow, SettingsSection } from './SettingsLayout';
import { ThemeSelect } from './ThemeSelect';

const DevModeField: FC = () => {
  const [devMode, setDevMode] = useAtom(devModeAtom);
  return (
    <ChoiceField
      label={<FormattedMessage defaultMessage="Dev Mode" />}
      hint={
        <FormattedMessage defaultMessage="Enable this if you want to debug or develop features." />
      }
    >
      {(control) => (
        <input
          type="checkbox"
          {...control}
          checked={devMode}
          onChange={(event) => setDevMode(event.target.checked)}
        />
      )}
    </ChoiceField>
  );
};

export const PaneSettings: FC = () => {
  const { data: currentUser } = useQueryCurrentUser();
  return (
    <PaneBox
      header={
        <PaneHeaderBox icon={<Settings />}>
          <FormattedMessage defaultMessage="Settings" />
        </PaneHeaderBox>
      }
    >
      <div className="p-pane grid grid-cols-[repeat(auto-fit,minmax(min(100%,22rem),1fr))] items-start gap-x-12 gap-y-8">
        {currentUser && (
          <div className="col-span-full">
            <AccountRow currentUser={currentUser} />
          </div>
        )}
        <SettingsSection title={<FormattedMessage defaultMessage="Appearance" />}>
          <SettingsRow label={<FormattedMessage defaultMessage="Language" />}>
            {({ id }) => <LocaleSelect id={id} />}
          </SettingsRow>
          <SettingsRow label={<FormattedMessage defaultMessage="Theme" />}>
            {({ id }) => <ThemeSelect id={id} />}
          </SettingsRow>
        </SettingsSection>
        <SettingsSection title={<FormattedMessage defaultMessage="Chat" />}>
          {currentUser && <SendKeyField />}
          {currentUser && <InGameKeyField />}
          <MessageDisplayFields />
          {currentUser && <EditDefaultColor currentUser={currentUser} />}
        </SettingsSection>
        <ColorVisionFields />
        <SettingsSection title={<FormattedMessage defaultMessage="Advanced" />}>
          {currentUser && <HanMatchingField />}
          <CustomCssField />
          <DevModeField />
        </SettingsSection>
      </div>
    </PaneBox>
  );
};

export default PaneSettings;
