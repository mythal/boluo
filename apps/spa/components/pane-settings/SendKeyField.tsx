import { type FC, Fragment } from 'react';
import { FormattedMessage } from 'react-intl';
import { Kbd } from '@boluo/ui/Kbd';
import { Select } from '@boluo/ui/Select';
import { isApple } from '@boluo/utils/browser';
import { useMutateSettings } from '@boluo/hooks/useMutateSettings';
import { neverMind } from '@boluo/utils/function';
import { useSettings } from '../../hooks/useSettings';
import { SettingsRow } from './SettingsLayout';

export const SendKeyField: FC = () => {
  const { trigger: updateSettings } = useMutateSettings();
  const enterSend = useSettings().enterSend ?? false;
  const handleChange = (enterSend: boolean) => {
    void updateSettings(
      { enterSend },
      { optimisticData: (current) => ({ ...current, enterSend }) },
    ).catch(neverMind);
  };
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
          onChange={(event) => handleChange(event.target.value === 'enter')}
        >
          <option value="enter">Enter ↵</option>
          <option value="modifier-enter">{isApple() ? '⌘' : 'Ctrl'} + Enter ↵</option>
        </Select>
      )}
    </SettingsRow>
  );
};
