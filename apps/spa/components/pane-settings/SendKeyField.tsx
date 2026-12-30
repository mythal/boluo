import { type FC, Fragment } from 'react';
import { FormattedMessage } from 'react-intl';
import { Kbd } from '@boluo/ui/Kbd';
import { Select } from '@boluo/ui/Select';
import { isApple } from '@boluo/utils/browser';
import { useUpdateSettings } from '@boluo/hooks/useUpdateSettings';
import { useSettings } from '../../hooks/useSettings';
import { SettingsRow } from './SettingsLayout';

export const SendKeyField: FC = () => {
  const { updateSettings } = useUpdateSettings();
  const enterSend = useSettings().enterSend ?? false;
  return (
    <SettingsRow
      label={<FormattedMessage defaultMessage="Send messages with" />}
      hint={
        <FormattedMessage
          defaultMessage="Use {key} to make a line break."
          values={{
            key: (
              <Fragment key="key-indicator">
                {enterSend && (
                  <>
                    <Kbd variant="small">Shift</Kbd>
                    <span> + </span>
                  </>
                )}
                <Kbd variant="small">↵</Kbd>
              </Fragment>
            ),
          }}
        />
      }
    >
      {(control) => (
        <Select
          {...control}
          value={enterSend ? 'enter' : 'modifier-enter'}
          onChange={(event) => updateSettings({ enterSend: event.target.value === 'enter' })}
        >
          <option value="enter">Enter ↵</option>
          <option value="modifier-enter">{isApple() ? '⌘' : 'Ctrl'} + Enter ↵</option>
        </Select>
      )}
    </SettingsRow>
  );
};
