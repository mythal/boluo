import type { Variables } from '@boluo/interpreter';
import clsx from 'clsx';
import { type FC, useState } from 'react';
import type { readPresetDraft } from '../../presets/draft';
import { PresetTrial } from './PresetTrial';
import { ScriptTrial } from './ScriptTrial';

interface Props {
  name: string;
  /** Null while the draft cannot be used. */
  data: ReturnType<typeof readPresetDraft>;
  source: string;
  variables: Variables;
}

/** Keeps the last usable trial in place, so that it does not come and go while typing. */
export const PresetTrialSection: FC<Props> = ({ name, data, source, variables }) => {
  const [usable, setUsable] = useState(data);
  if (data !== null && data !== usable) setUsable(data);
  const shown = data ?? usable;
  if (shown === null) return null;
  return (
    <div inert={data === null} className={clsx(data === null && 'opacity-50')}>
      {shown.kind === 'formula' ? (
        <PresetTrial name={name} data={shown} variables={variables} />
      ) : (
        <ScriptTrial name={name} data={shown} source={source} variables={variables} />
      )}
    </div>
  );
};
