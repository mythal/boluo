import { useMutateSettings } from '@boluo/hooks/useMutateSettings';
import type { Settings } from '@boluo/settings';
import { ChoiceField } from '@boluo/ui/Field';
import { neverMind } from '@boluo/utils/function';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { useSettings } from '../../hooks/useSettings';

export const MessageDisplayFields: FC = () => {
  const settings = useSettings();
  const { trigger: updateSettings } = useMutateSettings();
  const update = (patch: Partial<Settings>) => {
    void updateSettings(patch, {
      optimisticData: (current) => ({ ...current, ...patch }),
    }).catch(neverMind);
  };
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
              update({ layout: event.target.checked ? 'compact-layout' : 'irc-layout' })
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
              update({
                messageSize: event.target.checked ? 'message-size-large' : 'message-size-normal',
              })
            }
          />
        )}
      </ChoiceField>
    </>
  );
};
