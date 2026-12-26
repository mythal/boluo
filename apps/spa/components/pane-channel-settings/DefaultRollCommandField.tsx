import { type FC, useId } from 'react';
import { useFormContext } from 'react-hook-form';
import { FormattedMessage } from 'react-intl';
import { HelpText } from '@boluo/ui/HelpText';
import { TextInput } from '@boluo/ui/TextInput';
import { DicePresetsLink } from '../DicePresetsLink';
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
        <TextInput id={id} {...register('defaultRollCommand')} />
      </div>
      <div className="pt-1">
        <HelpText>
          <FormattedMessage defaultMessage="The command that will be inserted when the button is pressed." />{' '}
          <FormattedMessage
            defaultMessage="It can also be a <link>dice preset</link>."
            values={{
              link: (chunks) => <DicePresetsLink spaceId={spaceId}>{chunks}</DicePresetsLink>,
            }}
          />
        </HelpText>
      </div>
    </div>
  );
};
