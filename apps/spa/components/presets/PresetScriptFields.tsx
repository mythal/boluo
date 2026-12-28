import { Disclosure } from '@boluo/ui/Disclosure';
import { Field, FieldHint } from '@boluo/ui/Field';
import { TextArea, TextInput } from '@boluo/ui/TextInput';
import { type FC, useState } from 'react';
import { FormattedMessage, type IntlShape, useIntl } from 'react-intl';
import { isScriptTooLarge, type ScriptDraft, stateNamesIssue } from '../../presets/draft';

const apiExample = (intl: IntlShape): string => {
  const text = {
    max: intl.formatMessage({ defaultMessage: 'the highest possible total' }),
    summary: intl.formatMessage({ defaultMessage: 'Shown beside the result' }),
    detail: intl.formatMessage({ defaultMessage: 'Shown below the result, line by line' }),
    changes: intl.formatMessage({
      defaultMessage: 'Changes states. Use set instead of delta for a fixed value',
    }),
  };
  return `args.name            // number
rollArg(args.name)   // { total, dice }
maxArg(args.name)    // ${text.max}
rollDice(5, 10)      // [3, 10, 7, 1, 8]
states.san

// tone: positive, negative, special, muted
return {
  value: 3,
  // ${text.summary}
  summary: ['text', { type: 'die', value: 10, faces: 10, tone: 'positive' }],
  // ${text.detail}
  detail: [
    { type: 'line', content: [{ type: 'tag', text: 'tag', tone: 'negative' }] },
    { type: 'group', title: 'title', lines: [['line 1'], ['line 2']] },
    { type: 'table', rows: [[['cell 1'], ['cell 2']]] },
  ],
  // ${text.changes}
  changes: [{ state: 'san', delta: -3 }],
};`;
};

interface Props {
  script: ScriptDraft;
  disabled: boolean;
  onChange: (script: ScriptDraft) => void;
}

export const PresetScriptFields: FC<Props> = ({ script, disabled, onChange }) => {
  const intl = useIntl();
  const [isHelpOpen, setHelpOpen] = useState(false);
  const statesIssue = stateNamesIssue(script.statesText);
  const tooLarge = isScriptTooLarge(script.source);
  const edit = (change: Partial<ScriptDraft>) =>
    onChange({ ...script, ...change, isGenerated: false });
  return (
    <div className="space-y-4">
      <Field
        label={<FormattedMessage defaultMessage="States to change" />}
        hint={<FormattedMessage defaultMessage="Dice that change states must be rolled alone." />}
        error={
          statesIssue === 'Invalid' ? (
            <FormattedMessage defaultMessage="Separate the names with commas." />
          ) : (
            statesIssue === 'Duplicate' && (
              <FormattedMessage defaultMessage="Each state can only be listed once." />
            )
          )
        }
      >
        {(control) => (
          <TextInput
            {...control}
            className="font-mono"
            autoComplete="off"
            placeholder="hp, san"
            disabled={disabled}
            value={script.statesText}
            onChange={(event) => edit({ statesText: event.target.value })}
          />
        )}
      </Field>
      <div className="space-y-1.5">
        <Field
          label={<FormattedMessage defaultMessage="Script" />}
          error={tooLarge && <FormattedMessage defaultMessage="A script may be at most 64 KB." />}
        >
          {(control) => (
            <TextArea
              {...control}
              className="block h-80 w-full resize-y font-mono text-sm leading-relaxed whitespace-pre"
              wrap="off"
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              disabled={disabled}
              value={script.source}
              onChange={(event) => edit({ source: event.target.value })}
            />
          )}
        </Field>
        <Disclosure
          className="-mx-1"
          label={
            <span className="text-sm">
              <FormattedMessage defaultMessage="What a script can use" />
            </span>
          }
          open={isHelpOpen}
          onToggle={() => setHelpOpen((open) => !open)}
        >
          <div className="space-y-1.5 px-1">
            <FieldHint>
              <FormattedMessage defaultMessage="Define the function roll in JavaScript. Only value is required." />
            </FieldHint>
            <pre className="bg-surface-muted overflow-x-auto rounded-sm p-2 text-sm">
              {apiExample(intl)}
            </pre>
          </div>
        </Disclosure>
      </div>
    </div>
  );
};
