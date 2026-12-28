import { type FC, useId } from 'react';
import { useFormContext } from 'react-hook-form';
import { FormattedMessage } from 'react-intl';
import { HelpText } from '@boluo/ui/HelpText';
import { TextInput } from '@boluo/ui/TextInput';
import { PaneLink } from '../PaneLink';
import { type ChannelSettingsForm } from './form';

export const DefaultRollCommandField: FC<{ spaceId: string }> = ({ spaceId }) => {
  const id = useId();
  const { register } = useFormContext<ChannelSettingsForm>();
  return (
    <div className="DefaultRollCommandField">
      <label className="block pb-1" htmlFor={id}>
        <FormattedMessage defaultMessage="Default Roll Command" />
      </label>
      <div>
        <TextInput className="w-full" id={id} {...register('defaultRollCommand')} />
      </div>
      <div className="pt-1">
        <HelpText>
          <FormattedMessage defaultMessage="The command that will be inserted when the button is pressed." />{' '}
          <FormattedMessage
            defaultMessage="It can also be a <link>dice preset</link>."
            values={{
              link: (chunks) => (
                <PaneLink pane={{ type: 'DICE_PRESETS', spaceId }}>{chunks}</PaneLink>
              ),
            }}
          />
        </HelpText>
      </div>
    </div>
  );
};
