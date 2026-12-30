import { type InGameFont } from '@boluo/settings';
import { Button } from '@boluo/ui/Button';
import { LampSwitch } from '@boluo/ui/LampSwitch';
import { Tooltip } from '@boluo/ui/Tooltip';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { useUpdateSettings } from '@boluo/hooks/useUpdateSettings';
import { useAtomValue } from 'jotai';
import { devMode } from '../../state/dev.atoms';

interface Props {
  inGameFont?: InGameFont;
}

export const ChatContentContainerSettingsFont: FC<Props> = ({ inGameFont }) => {
  const { updateSettings } = useUpdateSettings();
  const enabled = inGameFont === 'in-game-serif';

  const toggleSerifFont = () => {
    const nextFont: InGameFont =
      inGameFont === 'in-game-serif' ? 'in-game-sans-serif' : 'in-game-serif';
    updateSettings({ inGameFont: nextFont });
  };
  const isDev = useAtomValue(devMode);
  if (!isDev) {
    return null;
  }
  return (
    <Tooltip
      content={<FormattedMessage defaultMessage="Switch to serif font for In-Game messages." />}
      placement="bottom-start"
      showsOnTouch
    >
      <Button small on={enabled} className="relative" onClick={toggleSerifFont}>
        <span className="font-old">
          <FormattedMessage defaultMessage="Serif" />
        </span>
        <LampSwitch isOn={enabled} />
      </Button>
    </Tooltip>
  );
};
