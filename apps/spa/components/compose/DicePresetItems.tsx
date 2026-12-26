import { useAtomValue } from 'jotai';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import type { UsablePreset } from '@boluo/interpreter';
import { loadedEntries } from '../../entries/scope-entries';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { availablePresets } from '../../presets/lookup';
import { DiceMenuItem } from './DiceMenuItem';

interface Props {
  onPick: (preset: UsablePreset) => void;
}

export const DicePresetItems: FC<Props> = ({ onPick }) => {
  const { speakerCountersAtom, spacePresetsAtom } = useChannelAtoms();
  const counters = useAtomValue(speakerCountersAtom);
  const spacePresets = useAtomValue(spacePresetsAtom);
  const presets = availablePresets(loadedEntries(counters), loadedEntries(spacePresets));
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
  return presets.map((preset) => (
    <DiceMenuItem key={preset.name} onClick={() => onPick(preset)}>
      <span>{preset.name}</span>
      {preset.data.params.map(({ name }) => (
        <span key={name} className="text-text-muted">
          {name}
        </span>
      ))}
    </DiceMenuItem>
  ));
};
