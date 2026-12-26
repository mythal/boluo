import { formatRollFormula, normalizeVariableLookupKey } from '@boluo/interpreter';
import { Button } from '@boluo/ui/Button';
import { Select } from '@boluo/ui/Select';
import clsx from 'clsx';
import type { FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { draftFromPreset, hasDraftChanged, type PresetDraft } from '../../presets/draft';
import { type PresetTemplate, presetTemplates } from '../../presets/templates';

interface Props {
  draft: PresetDraft;
  disabled: boolean;
  takenNames: ReadonlySet<string>;
  onPick: (draft: PresetDraft) => void;
}

export const TemplatePicker: FC<Props> = ({ draft, disabled, takenNames, onPick }) => {
  const intl = useIntl();
  const { common, others } = presetTemplates(intl);
  const fill = ({ key, aliases, data, source }: PresetTemplate): PresetDraft => {
    const free = aliases.filter((alias) => !takenNames.has(normalizeVariableLookupKey(alias)));
    return draftFromPreset({ key, aliases: free }, data, source);
  };
  const isPicked = (template: PresetTemplate) => !hasDraftChanged(draft, fill(template));
  const picked = others.find(isPicked);
  return (
    <div className="space-y-1.5">
      <span className="block">
        <FormattedMessage defaultMessage="Start from a template" />
      </span>
      <div className="flex flex-wrap gap-1.5">
        {common.map((template) => (
          <Button
            key={template.key}
            small
            on={isPicked(template)}
            disabled={disabled}
            title={
              template.data.kind === 'formula'
                ? formatRollFormula(template.data.formula)
                : intl.formatMessage({ defaultMessage: 'Script' })
            }
            onClick={() => onPick(fill(template))}
          >
            {template.label}
          </Button>
        ))}
        <div>
          <Select
            aria-label={intl.formatMessage({ defaultMessage: 'More templates' })}
            className={clsx('h-7 text-sm', picked && 'bg-action-secondary-bg-active')}
            disabled={disabled}
            value={picked?.key ?? ''}
            onChange={(event) => {
              const template = others.find(({ key }) => key === event.target.value);
              if (template) onPick(fill(template));
            }}
          >
            <option value="" hidden>
              {intl.formatMessage({ defaultMessage: 'More templates' })}
            </option>
            {others.map(({ key, label }) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Select>
        </div>
      </div>
    </div>
  );
};
