import { type MessageSize } from '@boluo/settings';
import { useUpdateSettings } from '@boluo/hooks/useUpdateSettings';
import { type FC } from 'react';
import { Button } from '@boluo/ui/Button';
import Icon from '@boluo/ui/Icon';
import AArrowUp from '@boluo/icons/AArrowUp';
import Shrink from '@boluo/icons/Shrink';
import { FormattedMessage } from 'react-intl';
import { LampSwitch } from '@boluo/ui/LampSwitch';

interface Props {
  messageSize?: MessageSize;
}

const NORMAL_MESSAGE_SIZE: MessageSize = 'message-size-normal';
const LARGE_MESSAGE_SIZE: MessageSize = 'message-size-large';

export const ChatContentContainerSettingsSize: FC<Props> = ({ messageSize }) => {
  const { updateSettings } = useUpdateSettings();
  const toggleMessageSize = () => {
    const nextSize: MessageSize =
      messageSize === LARGE_MESSAGE_SIZE ? NORMAL_MESSAGE_SIZE : LARGE_MESSAGE_SIZE;
    updateSettings({ messageSize: nextSize });
  };
  return (
    <Button
      className="relative"
      small
      aria-pressed={messageSize === LARGE_MESSAGE_SIZE}
      onClick={toggleMessageSize}
    >
      <Icon icon={AArrowUp} />
      <span className="hidden @xl:inline">
        <FormattedMessage defaultMessage="Large Text" />
      </span>
      <LampSwitch isOn={messageSize === LARGE_MESSAGE_SIZE} />
    </Button>
  );
};
