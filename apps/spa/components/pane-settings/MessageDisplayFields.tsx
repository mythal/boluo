import { useUpdateSettings } from '@boluo/hooks/useUpdateSettings';
import { ChoiceField } from '@boluo/ui/Field';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { useSettings } from '../../hooks/useSettings';

export const MessageDisplayFields: FC = () => {
  const settings = useSettings();
  const { updateSettings } = useUpdateSettings();
  return (
    <>
      <ChoiceField
        label={<FormattedMessage defaultMessage="Compact layout" />}
        hint={<FormattedMessage defaultMessage="Put names above messages to save width." />}
      >
        {(control) => (
          <input
            type="checkbox"
            {...control}
            checked={settings.layout === 'compact-layout'}
            onChange={(event) =>
              updateSettings({ layout: event.target.checked ? 'compact-layout' : 'irc-layout' })
            }
          />
        )}
      </ChoiceField>
      <ChoiceField label={<FormattedMessage defaultMessage="Large message text" />}>
        {(control) => (
          <input
            type="checkbox"
            {...control}
            checked={settings.messageSize === 'message-size-large'}
            onChange={(event) =>
              updateSettings({
                messageSize: event.target.checked ? 'message-size-large' : 'message-size-normal',
              })
            }
          />
        )}
      </ChoiceField>
    </>
  );
};
