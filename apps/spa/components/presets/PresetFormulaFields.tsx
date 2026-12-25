import type { CocRollSubType } from '@boluo/api';
import { parseRollFormula } from '@boluo/interpreter';
import Plus from '@boluo/icons/Plus';
import { Button } from '@boluo/ui/Button';
import { CopyableCode } from '@boluo/ui/CopyableCode';
import { Select } from '@boluo/ui/Select';
import { TextInput } from '@boluo/ui/TextInput';
import clsx from 'clsx';
import { type FC, type ReactNode, useId } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import {
  type CocFields,
  type DiceFields,
  editFields,
  editFormulaText,
  fieldSyntax,
  type FormulaDraft,
  type FormulaFields,
  formulaType,
  type FormulaType,
  isFormOutdated,
  readFields,
  suggestParentheses,
  switchFormulaType,
} from '../../presets/formula-draft';
import { FieldError, FieldHint, FieldLabel, FieldStatus } from '../entries/Field';
import { type FormProps, FormField, SyntaxLabel } from './FormField';
import { PoolForm } from './PoolForm';

const DiceForm: FC<FormProps<DiceFields>> = ({
  fields,
  syntax,
  invalid,
  suggestionsId,
  onChange,
}) => {
  const intl = useIntl();
  const id = useId();
  return (
    <>
      <div className="grid grid-cols-2 gap-2.5">
        <FormField
          label={<FormattedMessage defaultMessage="Number of dice" />}
          invalid={invalid.has('count')}
          inputMode="numeric"
          value={fields.count}
          onChange={(count) => onChange({ ...fields, count })}
        />
        <FormField
          label={<FormattedMessage defaultMessage="Faces" />}
          invalid={invalid.has('face')}
          inputMode="numeric"
          value={fields.face}
          onChange={(face) => onChange({ ...fields, face })}
        />
      </div>
      <div className="space-y-1.5">
        <SyntaxLabel htmlFor={`${id}-keep`} syntax={syntax.keep}>
          <FormattedMessage defaultMessage="Dice to keep" />
        </SyntaxLabel>
        <div className="flex gap-1.5">
          <div className="min-w-0 flex-1">
            <Select
              className="h-full"
              id={`${id}-keep`}
              value={fields.keep}
              onChange={({ target: { value } }) =>
                onChange({
                  ...fields,
                  keep: value === 'HIGH' || value === 'LOW' ? value : 'ALL',
                })
              }
            >
              <option value="ALL">{intl.formatMessage({ defaultMessage: 'All dice' })}</option>
              <option value="HIGH">{intl.formatMessage({ defaultMessage: 'The highest' })}</option>
              <option value="LOW">{intl.formatMessage({ defaultMessage: 'The lowest' })}</option>
            </Select>
          </div>
          <TextInput
            // Keeps its place, so that choosing what to keep does not move anything.
            className={clsx('w-20 font-mono', fields.keep === 'ALL' && 'invisible')}
            inputMode="numeric"
            autoComplete="off"
            aria-label={intl.formatMessage({ defaultMessage: 'How many dice to keep' })}
            variant={invalid.has('keepCount') ? 'error' : 'normal'}
            value={fields.keepCount}
            onChange={(event) => onChange({ ...fields, keepCount: event.target.value })}
          />
        </div>
      </div>
      <FormField
        label={<FormattedMessage defaultMessage="Modifier" />}
        syntax={syntax.modifier}
        invalid={invalid.has('modifier')}
        suggestionsId={suggestionsId}
        value={fields.modifier}
        onChange={(modifier) => onChange({ ...fields, modifier })}
      />
    </>
  );
};

const CocForm: FC<FormProps<CocFields>> = ({
  fields,
  syntax,
  invalid,
  suggestionsId,
  onChange,
}) => {
  const intl = useIntl();
  const subTypes: Array<[CocRollSubType, string]> = [
    ['PENALTY_2', intl.formatMessage({ defaultMessage: 'Penalty 2' })],
    ['PENALTY', intl.formatMessage({ defaultMessage: 'Penalty 1' })],
    [
      'NORMAL',
      intl.formatMessage({ defaultMessage: 'None', description: 'No bonus or penalty dice' }),
    ],
    ['BONUS', intl.formatMessage({ defaultMessage: 'Bonus 1' })],
    ['BONUS_2', intl.formatMessage({ defaultMessage: 'Bonus 2' })],
  ];
  return (
    <>
      <div className="space-y-1.5">
        <SyntaxLabel syntax={syntax.subType}>
          <FormattedMessage defaultMessage="Bonus and penalty dice" />
        </SyntaxLabel>
        <div
          role="group"
          aria-label={intl.formatMessage({ defaultMessage: 'Bonus and penalty dice' })}
          className="flex flex-wrap gap-1"
        >
          {subTypes.map(([subType, label]) => (
            <Button
              key={subType}
              small
              className="flex-auto px-1.5!"
              on={fields.subType === subType}
              onClick={() => onChange({ ...fields, subType })}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
      <FormField
        label={<FormattedMessage defaultMessage="Target" />}
        invalid={invalid.has('target')}
        placeholder={intl.formatMessage({ defaultMessage: 'Leave empty to only roll' })}
        suggestionsId={suggestionsId}
        value={fields.target}
        onChange={(target) => onChange({ ...fields, target })}
      />
    </>
  );
};

const OtherExamples: FC = () => {
  const examples: Array<[string, ReactNode]> = [
    ['2d6+1d4', <FormattedMessage key="add" defaultMessage="Add different dice together" />],
    ['3#1d20', <FormattedMessage key="repeat" defaultMessage="Roll the same dice 3 times" />],
    ['(1d6+2)*5', <FormattedMessage key="math" defaultMessage="Arithmetic with parentheses" />],
    ['dF', <FormattedMessage key="fate" defaultMessage="Fate dice" />],
  ];
  return (
    <ul className="space-y-1">
      {examples.map(([code, description]) => (
        <li key={code} className="flex flex-wrap items-center gap-x-2 text-sm">
          <CopyableCode text={code} className="px-1.5 py-0.5 font-mono" />
          <span className="text-text-secondary">{description}</span>
        </li>
      ))}
    </ul>
  );
};

const TypeDescription: FC<{ type: FormulaType }> = ({ type }) => {
  switch (type) {
    case 'Pool':
      return <FormattedMessage defaultMessage="Count the successes." />;
    case 'Dice':
      return <FormattedMessage defaultMessage="Add up the dice." />;
    case 'Coc':
      return <FormattedMessage defaultMessage="Roll 1d100. Succeeds at or below the target." />;
    case 'Other':
      return <FormattedMessage defaultMessage="Write the expression above, for example:" />;
  }
};

const Form: FC<FormProps<FormulaFields>> = ({ fields, ...props }) => {
  switch (fields.type) {
    case 'Pool':
      return <PoolForm {...props} fields={fields} />;
    case 'Dice':
      return <DiceForm {...props} fields={fields} />;
    case 'Coc':
      return <CocForm {...props} fields={fields} />;
  }
};

const FieldsError: FC<{ fields: FormulaFields; invalid: ReadonlySet<string> }> = ({
  fields,
  invalid,
}) => {
  if (invalid.has('counter')) {
    return <FormattedMessage defaultMessage="The number of dice must be a number or a name." />;
  }
  if (invalid.has('count')) {
    return <FormattedMessage defaultMessage="The number of dice must be from 1 to 64." />;
  }
  if (invalid.has('face')) {
    return <FormattedMessage defaultMessage="Faces must be from 1 to 9999." />;
  }
  if (invalid.has('again')) {
    return <FormattedMessage defaultMessage="Add dice at 2 or more, up to the faces." />;
  }
  if (invalid.has('keepCount')) {
    return <FormattedMessage defaultMessage="Keep from 1 up to the number of dice." />;
  }
  if (invalid.has('modifier')) {
    return <FormattedMessage defaultMessage="The modifier must be a number or a name." />;
  }
  if (invalid.has('target')) {
    return <FormattedMessage defaultMessage="The target must be a number or a name." />;
  }
  if (fields.type === 'Pool' && fields.rules.some(({ id }) => invalid.has(id))) {
    return <FormattedMessage defaultMessage="Conditions need a number or a name." />;
  }
  return <FormattedMessage defaultMessage="At least one condition must be “+1 success”." />;
};

interface Props {
  formula: FormulaDraft;
  params: readonly string[];
  unusedParams: readonly string[];
  usedStates: readonly string[];
  disabled: boolean;
  onChange: (formula: FormulaDraft) => void;
  onAddParam: (name: string) => void;
}

export const PresetFormulaFields: FC<Props> = ({
  formula,
  params,
  unusedParams,
  usedStates,
  disabled,
  onChange,
  onAddParam,
}) => {
  const intl = useIntl();
  const id = useId();
  const { text, fields } = formula;
  const isTextInvalid = parseRollFormula(text) === null;
  const isOutdated = isFormOutdated(formula);
  const suggestion = isTextInvalid ? suggestParentheses(text) : null;
  const invalid: ReadonlySet<string> =
    isOutdated || fields === null ? new Set() : readFields(fields).invalid;
  const [unusedParam] = unusedParams;
  const type = formulaType(formula);
  const syntax: Record<string, string> = fields === null ? {} : fieldSyntax(fields);
  const types: Array<[FormulaType, string]> = [
    ['Pool', intl.formatMessage({ defaultMessage: 'Dice pool' })],
    ['Dice', intl.formatMessage({ defaultMessage: 'Ordinary dice' })],
    ['Coc', intl.formatMessage({ defaultMessage: 'Call of Cthulhu check' })],
    ['Other', intl.formatMessage({ defaultMessage: 'Other', description: 'Kind of dice roll' })],
  ];
  return (
    <div className="space-y-2">
      <datalist id={`${id}-names`}>
        {params.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <div className="space-y-1.5">
        <FieldLabel htmlFor={`${id}-text`}>
          <FormattedMessage defaultMessage="Expression" />
        </FieldLabel>
        <TextInput
          id={`${id}-text`}
          className="w-full font-mono"
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          variant={isTextInvalid ? 'error' : 'normal'}
          value={text}
          onChange={(event) => onChange(editFormulaText(formula, event.target.value))}
        />
        <FieldStatus>
          {suggestion !== null ? (
            <>
              <FieldError>
                <FormattedMessage defaultMessage="Use parentheses." />
              </FieldError>
              <Button
                small
                disabled={disabled}
                onClick={() => onChange(editFormulaText(formula, suggestion))}
              >
                <span>
                  <FormattedMessage
                    defaultMessage="Change to {code}"
                    values={{ code: <code className="font-mono">{suggestion}</code> }}
                  />
                </span>
              </Button>
            </>
          ) : isTextInvalid ? (
            <FieldError>
              <FormattedMessage defaultMessage="Could not read this expression." />
            </FieldError>
          ) : fields !== null && invalid.size > 0 ? (
            <FieldError>
              <FieldsError fields={fields} invalid={invalid} />
            </FieldError>
          ) : usedStates.length > 0 ? (
            <>
              <FormattedMessage defaultMessage="Read from states:" />
              {usedStates.map((name) => {
                const title = intl.formatMessage(
                  { defaultMessage: 'Make “{name}” a parameter' },
                  { name },
                );
                return (
                  <Button
                    key={name}
                    small
                    className="gap-1"
                    disabled={disabled}
                    title={title}
                    aria-label={title}
                    onClick={() => onAddParam(name)}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span className="font-mono">{name}</span>
                  </Button>
                );
              })}
            </>
          ) : unusedParam !== undefined ? (
            <span>
              <FormattedMessage
                defaultMessage="“{name}” is not used. Try {pool} or {sum}."
                values={{
                  name: unusedParam,
                  pool: (
                    <code className="font-mono">
                      ({unusedParam}){'d10s>=8'}
                    </code>
                  ),
                  sum: <code className="font-mono">1d20+{unusedParam}</code>,
                }}
              />
            </span>
          ) : (
            <span>
              <FormattedMessage
                defaultMessage="Names of parameters and states work too, such as {code}."
                values={{
                  code: (
                    <code className="font-mono">
                      1d20+
                      <FormattedMessage
                        defaultMessage="STR"
                        description="Example name of a character state"
                      />
                    </code>
                  ),
                }}
              />
            </span>
          )}
        </FieldStatus>
      </div>
      <div className="border-border-subtle space-y-3 rounded border p-3">
        <div className="space-y-1.5">
          <SyntaxLabel htmlFor={`${id}-type`} syntax={syntax.type}>
            <FormattedMessage defaultMessage="Type" />
          </SyntaxLabel>
          <Select
            id={`${id}-type`}
            disabled={disabled}
            value={type}
            onChange={(event) =>
              onChange(switchFormulaType(formula, event.target.value as FormulaType, params[0]))
            }
          >
            {types.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <FieldHint>
            <TypeDescription type={type} />
          </FieldHint>
        </div>
        {fields === null ? (
          <OtherExamples />
        ) : (
          <fieldset
            disabled={disabled}
            inert={isOutdated}
            className={clsx('min-w-0 space-y-3', isOutdated && 'opacity-50')}
          >
            <Form
              fields={fields}
              syntax={syntax}
              invalid={invalid}
              suggestionsId={`${id}-names`}
              onChange={(fields) => onChange(editFields(formula, fields))}
            />
          </fieldset>
        )}
      </div>
    </div>
  );
};
