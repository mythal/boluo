import type { CountRuleOp } from '@boluo/api';
import { COUNT_RULE_SYMBOLS } from '@boluo/interpreter/count-roll';
import Plus from '@boluo/icons/Plus';
import X from '@boluo/icons/X';
import { Button } from '@boluo/ui/Button';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { FieldGroup } from '@boluo/ui/Field';
import { Select } from '@boluo/ui/Select';
import { TextInput } from '@boluo/ui/TextInput';
import { type FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { newRule, type PoolFields, type RuleFields } from '../../presets/formula-draft';
import { FormField, type FormProps, fieldSyntaxAside } from './FormField';

const RULE_OPS: readonly CountRuleOp[] = ['>=', '<=', '=', '!=', '>', '<'];

export const PoolForm: FC<FormProps<PoolFields>> = ({
  fields,
  syntax,
  invalid,
  suggestionsId,
  onChange,
}) => {
  const intl = useIntl();
  const updateRule = (ruleId: string, change: Partial<RuleFields>) =>
    onChange({
      ...fields,
      rules: fields.rules.map((rule) => (rule.id === ruleId ? { ...rule, ...change } : rule)),
    });

  return (
    <>
      <div className="grid grid-cols-2 items-end gap-2.5 @lg:grid-cols-3">
        <FormField
          label={<FormattedMessage defaultMessage="Number of dice" />}
          invalid={invalid.has('counter')}
          suggestionsId={suggestionsId}
          value={fields.counter}
          onChange={(counter) => onChange({ ...fields, counter })}
        />
        <FormField
          label={<FormattedMessage defaultMessage="Faces" />}
          invalid={invalid.has('face')}
          inputMode="numeric"
          value={fields.face}
          onChange={(face) => onChange({ ...fields, face })}
        />
        <FormField
          className="col-span-2 @lg:col-span-1"
          label={<FormattedMessage defaultMessage="Add a die at" />}
          syntax={syntax.again}
          invalid={invalid.has('again')}
          inputMode="numeric"
          placeholder={intl.formatMessage({
            defaultMessage: 'Never',
            description: 'Dice are never added to the pool',
          })}
          value={fields.again}
          onChange={(again) => onChange({ ...fields, again })}
        />
      </div>
      <FieldGroup
        label={<FormattedMessage defaultMessage="Conditions for each die" />}
        aside={fieldSyntaxAside(syntax.rules)}
      >
        <div className="space-y-1.5">
          {fields.rules.map((rule) => (
            <div key={rule.id} className="flex gap-1.5">
              <div className="shrink-0">
                <Select
                  className="h-full"
                  aria-label={intl.formatMessage({ defaultMessage: 'Effect' })}
                  value={rule.score}
                  onChange={(event) => updateRule(rule.id, { score: Number(event.target.value) })}
                >
                  <option value={1}>{intl.formatMessage({ defaultMessage: '+1' })}</option>
                  <option value={-1}>{intl.formatMessage({ defaultMessage: '−1' })}</option>
                  <option value={0}>{intl.formatMessage({ defaultMessage: 'Mark' })}</option>
                </Select>
              </div>
              <div className="shrink-0">
                <Select
                  className="h-full"
                  aria-label={intl.formatMessage({ defaultMessage: 'Comparison' })}
                  value={rule.op}
                  onChange={(event) =>
                    updateRule(rule.id, { op: event.target.value as CountRuleOp })
                  }
                >
                  {RULE_OPS.map((op) => (
                    <option key={op} value={op}>
                      {COUNT_RULE_SYMBOLS[op]}
                    </option>
                  ))}
                </Select>
              </div>
              <TextInput
                className="min-w-0 flex-1 font-mono"
                list={suggestionsId}
                autoComplete="off"
                aria-label={intl.formatMessage({ defaultMessage: 'Compare with' })}
                aria-invalid={invalid.has(rule.id) || undefined}
                value={rule.value}
                onChange={(event) => updateRule(rule.id, { value: event.target.value })}
              />
              <ButtonInline
                className="shrink-0"
                title={intl.formatMessage({ defaultMessage: 'Remove condition' })}
                aria-label={intl.formatMessage({ defaultMessage: 'Remove condition' })}
                onClick={() =>
                  onChange({ ...fields, rules: fields.rules.filter(({ id }) => id !== rule.id) })
                }
              >
                <X className="h-4 w-4" />
              </ButtonInline>
            </div>
          ))}
          <Button
            small
            onClick={() => onChange({ ...fields, rules: [...fields.rules, newRule(1, '=', '1')] })}
          >
            <Plus className="h-3.5 w-3.5" />
            <FormattedMessage defaultMessage="Add condition" />
          </Button>
        </div>
      </FieldGroup>
    </>
  );
};
