import { useAtomValue } from 'jotai';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { insertablePresets, type PresetSuggestion } from '../../presets/lookup';
import { DiceMenuItem } from './DiceMenuItem';

interface Props {
  onPick: (preset: PresetSuggestion) => void;
}

export const DicePresetItems: FC<Props> = ({ onPick }) => {
  const { composeAtom, callablePresetsAtom, speakerCountersAtom, spacePresetsAtom } =
    useChannelAtoms();
  const counters = useAtomValue(speakerCountersAtom);
  const spacePresets = useAtomValue(spacePresetsAtom);
  const { suggestions: presets } = useAtomValue(callablePresetsAtom);
  const { source } = useAtomValue(composeAtom);
  if (presets.length === 0) {
    const sources = [counters.type, spacePresets.type];
    return (
      <div className="text-text-muted px-2 py-1.5">
        {sources.includes('Loading') ? (
          '…'
        ) : sources.includes('Error') ? (
          <FormattedMessage defaultMessage="Dice presets could not be loaded." />
        ) : (
          <FormattedMessage defaultMessage="No presets yet." />
        )}
      </div>
    );
  }
  return insertablePresets(presets, source).map((preset) => (
    <DiceMenuItem key={preset.key} onClick={() => onPick(preset)}>
      <span>{preset.key}</span>
      {preset.data.params.map(({ name }) => (
        <span key={name} className="text-text-muted">
          {name}
        </span>
      ))}
    </DiceMenuItem>
  ));
};
