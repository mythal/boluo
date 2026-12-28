import { type FC } from 'react';
import { useFormContext } from 'react-hook-form';
import { FormattedMessage } from 'react-intl';
import { Field } from '@boluo/ui/Field';
import { TextInput } from '@boluo/ui/TextInput';
import { PaneLink } from '../PaneLink';
import { type ChannelSettingsForm } from './form';

export const DefaultRollCommandField: FC<{ spaceId: string }> = ({ spaceId }) => {
  const { register } = useFormContext<ChannelSettingsForm>();
  return (
    <Field
      className="DefaultRollCommandField"
      label={<FormattedMessage defaultMessage="Default Roll Command" />}
      hint={
        <>
          <FormattedMessage defaultMessage="The command that will be inserted when the button is pressed." />{' '}
          <FormattedMessage
            defaultMessage="It can also be a <link>dice preset</link>."
            values={{
              link: (chunks) => (
                <PaneLink pane={{ type: 'DICE_PRESETS', spaceId }}>{chunks}</PaneLink>
              ),
            }}
          />
        </>
      }
    >
      {(control) => <TextInput {...control} {...register('defaultRollCommand')} />}
    </Field>
  );
};
