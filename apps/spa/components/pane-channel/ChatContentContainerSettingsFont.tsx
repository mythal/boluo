import { type InGameFont } from '@boluo/settings';
import { Button } from '@boluo/ui/Button';
import { LampSwitch } from '@boluo/ui/LampSwitch';
import { Tooltip } from '@boluo/ui/Tooltip';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { type MutateSettingsTrigger } from '@boluo/hooks/useMutateSettings';
import { useAtomValue } from 'jotai';
import { devMode } from '../../state/dev.atoms';
import { neverMind } from '@boluo/utils/function';

interface Props {
  inGameFont?: InGameFont;
  updateSettings: MutateSettingsTrigger;
}

export const ChatContentContainerSettingsFont: FC<Props> = ({ inGameFont, updateSettings }) => {
  const enabled = inGameFont === 'in-game-serif';

  const toggleSerifFont = () => {
    const nextFont: InGameFont =
      inGameFont === 'in-game-serif' ? 'in-game-sans-serif' : 'in-game-serif';
    void updateSettings(
      { inGameFont: nextFont },
      {
        optimisticData: (current) => ({ ...current, inGameFont: nextFont }),
      },
    ).catch(neverMind);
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
