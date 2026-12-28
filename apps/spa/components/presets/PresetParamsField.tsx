import ChevronUp from '@boluo/icons/ChevronUp';
import Plus from '@boluo/icons/Plus';
import X from '@boluo/icons/X';
import { Button } from '@boluo/ui/Button';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { FieldError, FieldGroup, FieldHint } from '@boluo/ui/Field';
import { Select } from '@boluo/ui/Select';
import { TextInput } from '@boluo/ui/TextInput';
import { type FC, useId } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import {
  addParam,
  moveParamUp,
  paramNameIssue,
  type PresetDraft,
  removeParam,
  renameParam,
  setParamType,
} from '../../presets/draft';

interface Props {
  draft: PresetDraft;
  disabled: boolean;
  onChange: (draft: PresetDraft) => void;
}

export const PresetParamsField: FC<Props> = ({ draft, disabled, onChange }) => {
  const intl = useIntl();
  const issueId = useId();
  const { params } = draft;
  const issues = params.map((param) => paramNameIssue(params, param));
  return (
    <FieldGroup label={<FormattedMessage defaultMessage="Parameters" />}>
      <div className="space-y-1.5">
        <FieldHint>
          <FormattedMessage defaultMessage="Values that depend on the situation, such as a difficulty." />
        </FieldHint>
        {params.map((param, index) => (
          <div key={param.id} className="flex gap-1.5">
            <TextInput
              className="min-w-0 flex-1 font-mono"
              autoComplete="off"
              aria-label={intl.formatMessage(
                { defaultMessage: 'Parameter {number}' },
                { number: index + 1 },
              )}
              disabled={disabled}
              aria-invalid={issues[index] !== null}
              aria-describedby={issues[index] === null ? undefined : issueId}
              value={param.name}
              onChange={(event) => onChange(renameParam(draft, param.id, event.target.value))}
            />
            {draft.kind === 'script' && (
              <div className="shrink-0">
                <Select
                  className="h-full"
                  aria-label={intl.formatMessage(
                    { defaultMessage: 'Type of parameter {number}' },
                    { number: index + 1 },
                  )}
                  disabled={disabled}
                  value={param.type}
                  onChange={(event) =>
                    onChange(
                      setParamType(
                        draft,
                        param.id,
                        event.target.value === 'dice' ? 'dice' : 'number',
                      ),
                    )
                  }
                >
                  <option value="number">{intl.formatMessage({ defaultMessage: 'Number' })}</option>
                  <option value="dice">{intl.formatMessage({ defaultMessage: 'Dice' })}</option>
                </Select>
              </div>
            )}
            <ButtonInline
              className="shrink-0"
              disabled={disabled || index === 0}
              title={intl.formatMessage({ defaultMessage: 'Move up' })}
              aria-label={intl.formatMessage({ defaultMessage: 'Move up' })}
              onClick={() => onChange(moveParamUp(draft, param.id))}
            >
              <ChevronUp className="h-4 w-4" />
            </ButtonInline>
            <ButtonInline
              className="shrink-0"
              disabled={disabled}
              title={intl.formatMessage({ defaultMessage: 'Remove parameter' })}
              aria-label={intl.formatMessage({ defaultMessage: 'Remove parameter' })}
              onClick={() => onChange(removeParam(draft, param.id))}
            >
              <X className="h-4 w-4" />
            </ButtonInline>
          </div>
        ))}
        <div className="flex min-h-10 items-center gap-2">
          <Button
            small
            className="shrink-0"
            disabled={disabled}
            onClick={() => onChange(addParam(draft))}
          >
            <Plus className="h-3.5 w-3.5" />
            <FormattedMessage defaultMessage="Add parameter" />
          </Button>
          {issues.includes('Invalid') ? (
            <FieldError id={issueId}>
              <FormattedMessage defaultMessage="Names cannot be empty, or look like 1x or d20." />
            </FieldError>
          ) : (
            issues.includes('Duplicate') && (
              <FieldError id={issueId}>
                <FormattedMessage defaultMessage="Each parameter needs its own name." />
              </FieldError>
            )
          )}
        </div>
      </div>
    </FieldGroup>
  );
};
