import { readRollPayload, ROLL_COMPONENT_TYPE } from '@boluo/components/roll';
import CodeXml from '@boluo/icons/CodeXml';
import TextCursorInput from '@boluo/icons/TextCursorInput';
import { formatRollFormula } from '@boluo/interpreter';
import clsx from 'clsx';
import { type FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import type { ScopeEntry } from '../../entries/scope-entries';
import { presetCommandName } from '../../presets/command';

const PresetSummary: FC<{ preset: ScopeEntry; small: boolean }> = ({ preset, small }) => {
  const intl = useIntl();
  const data = readRollPayload(preset.components[ROLL_COMPONENT_TYPE]);
  const params = data?.params ?? [];
  const isScript = data?.kind === 'script';
  const Icon = isScript ? CodeXml : TextCursorInput;
  return (
    <>
      <span
        className={clsx('flex flex-wrap items-baseline gap-x-2 wrap-anywhere', small && 'text-sm')}
      >
        <span className="font-semibold">{preset.key}</span>
        {params.map(({ name }) => (
          <span key={name} className="text-text-secondary">
            {name}
          </span>
        ))}
        {data !== null && (
          <span
            className="text-text-muted ml-auto self-center"
            title={
              isScript
                ? intl.formatMessage({ defaultMessage: 'Script' })
                : intl.formatMessage({ defaultMessage: 'Expression' })
            }
          >
            <Icon className="h-3.5 w-3.5" />
          </span>
        )}
      </span>
      <span
        className={clsx(
          'text-text-muted flex flex-wrap gap-x-3 wrap-anywhere',
          small ? 'text-xs' : 'text-sm',
        )}
      >
        {data === null ? (
          <FormattedMessage defaultMessage="Cannot be used in this version" />
        ) : (
          <>
            {[preset.key, ...preset.aliases].map((name) => (
              // Not monospaced, or the wide dot would look like an indent.
              <span key={name} className="text-text-secondary">
                {presetCommandName(name, params)}
              </span>
            ))}
            {data.kind === 'formula' && <code>{formatRollFormula(data.formula)}</code>}
          </>
        )}
      </span>
    </>
  );
};

interface Props {
  presets: readonly ScopeEntry[];
  small?: boolean;
  /** Absent if the user may not edit them. */
  onSelect?: (entryId: string) => void;
}

const itemClassName =
  'border-border-default bg-surface-default block w-full rounded border px-3 py-2 text-left';

export const PresetList: FC<Props> = ({ presets, small = false, onSelect }) => (
  <ul className="card-columns grid items-start gap-1.5">
    {presets.map((preset) => (
      <li key={preset.id}>
        {onSelect ? (
          <button
            type="button"
            onClick={() => onSelect(preset.id)}
            className={`${itemClassName} hover:bg-surface-interactive-hover focus-visible:ring-border-focus cursor-pointer transition-colors focus-visible:ring-2 focus-visible:outline-none`}
          >
            <PresetSummary preset={preset} small={small} />
          </button>
        ) : (
          <div className={itemClassName}>
            <PresetSummary preset={preset} small={small} />
          </div>
        )}
      </li>
    ))}
  </ul>
);
