import Cubes from '@boluo/icons/Cubes';
import { type FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import type { MaybeEvalutedExprOf } from '@boluo/api';
import type { ScriptNode } from '@boluo/interpreter/script';
import { scriptArgsText, scriptProblemText } from '@boluo/interpreter/script';
import { Delay } from '../Delay';
import { FallbackIcon } from '../FallbackIcon';
import { Result } from './Result';
import { RollBox } from './RollBox';
import { type ScriptState, useScriptOutcomes } from './script-outcome';
import { ScriptDetail, ScriptInlineDetail, ScriptLine } from './ScriptDisplay';
import { useIsTopLevel } from './top-level';

interface Props {
  node: MaybeEvalutedExprOf<'ScriptRoll'>;
}

const Outcome: FC<{ node: ScriptNode; state: ScriptState }> = ({ node, state }) => {
  const intl = useIntl();
  const { retry } = useScriptOutcomes();
  const topLevel = useIsTopLevel();
  if (state.type === 'Pending') {
    return (
      <span role="status" className="text-text-muted">
        <FormattedMessage defaultMessage="Calculating…" />
      </span>
    );
  }
  if (state.type === 'Done') {
    const hasInlineDetail = !topLevel && state.detail.length > 0;
    return (
      <>
        <ScriptLine content={state.summary} />
        {hasInlineDetail && (
          <>
            {state.summary.length > 0 && <span className="text-text-muted">; </span>}
            <ScriptInlineDetail detail={state.detail} />
          </>
        )}{' '}
        <Result final={topLevel} noEqual={state.summary.length === 0 && !hasInlineDetail}>
          {state.value}
        </Result>
      </>
    );
  }
  return (
    <span className="text-state-danger-text">
      ⚠ {scriptProblemText(intl, state)}
      {state.type === 'Unavailable' && (
        <button
          type="button"
          className="text-text-primary ml-1 cursor-pointer underline"
          onClick={(event) => {
            event.stopPropagation();
            retry(node);
          }}
          onDoubleClick={(event) => event.stopPropagation()}
        >
          <FormattedMessage defaultMessage="Retry" />
        </button>
      )}
    </span>
  );
};

export const EntityExprScriptRoll: FC<Props> = ({ node }) => {
  const topLevel = useIsTopLevel();
  const { read } = useScriptOutcomes();
  const state = 'seed' in node ? read(node) : null;
  const args = scriptArgsText(node);
  return (
    <>
      <RollBox>
        <Delay fallback={<FallbackIcon />}>
          <Cubes className="inline" />
        </Delay>{' '}
        <span>{node.name}</span>{' '}
        {args !== '' && <span className="text-text-muted text-xs">({args})</span>}{' '}
        {'seed' in node && state ? <Outcome node={node} state={state} /> : <span>= ??</span>}
      </RollBox>
      {topLevel && state?.type === 'Done' && state.detail.length > 0 && (
        <ScriptDetail detail={state.detail} />
      )}
    </>
  );
};
