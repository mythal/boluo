import Cubes from '@boluo/icons/Cubes';
import clsx from 'clsx';
import { type FC, Fragment, memo } from 'react';
import { type IntlShape, useIntl } from 'react-intl';
import type { CountDie, MaybeEvalutedExprOf } from '@boluo/api';
import {
  countRollDice,
  countRollLegend,
  type CountRollLegendItem,
  countRollNotices,
  dieSymbols,
} from '@boluo/interpreter/count-roll';
import { Delay } from '../Delay';
import { FallbackIcon } from '../FallbackIcon';
import { Result } from './Result';
import { RollBox } from './RollBox';
import { useIsTopLevel } from './top-level';

interface Props {
  node: MaybeEvalutedExprOf<'CountRoll'>;
}

const legendTitle = (intl: IntlShape, type: CountRollLegendItem['type']): string => {
  switch (type) {
    case 'Again':
      return intl.formatMessage({ defaultMessage: 'Adds another die' });
    case 'Hit':
      return intl.formatMessage({ defaultMessage: 'Adds one success' });
    case 'Penalty':
      return intl.formatMessage({ defaultMessage: 'Removes one success' });
    case 'Mark':
      return intl.formatMessage({ defaultMessage: 'Marked and counted only' });
  }
};

const Die: FC<{ die: CountDie }> = ({ die }) => {
  const symbols = dieSymbols(die);
  return (
    <span className={clsx('whitespace-nowrap', symbols && 'text-text-primary font-bold')}>
      {die.value}
      {symbols && <span className="text-xs">{symbols}</span>}
    </span>
  );
};

const Round: FC<{ dice: CountDie[] }> = ({ dice }) => (
  <span className="text-text-muted">
    [
    {dice.map((die, index) => (
      /* eslint-disable-next-line @eslint-react/no-array-index-key -- Roll results are immutable and rendered in order. */
      <Fragment key={index}>
        {index > 0 && ', '}
        <Die die={die} />
      </Fragment>
    ))}
    ]
  </span>
);

export const EntityExprCountRoll: FC<Props> = memo(({ node }: Props) => {
  const intl = useIntl();
  const topLevel = useIsTopLevel();
  return (
    <RollBox>
      <Delay fallback={<FallbackIcon />}>
        <Cubes className="inline" />
      </Delay>{' '}
      {node.name && <span>{node.name} </span>}
      <span>{countRollDice(node)}</span>{' '}
      <span className="text-text-muted text-xs">
        (
        {countRollLegend(node).map(({ type, text }, index) => (
          /* eslint-disable-next-line @eslint-react/no-array-index-key -- The rules of a sent roll never change. */
          <Fragment key={index}>
            {index > 0 && ', '}
            <span title={legendTitle(intl, type)}>{text}</span>
          </Fragment>
        ))}
        )
      </span>{' '}
      {'rounds' in node ? (
        <>
          {node.rounds.map((dice, index) => (
            /* eslint-disable-next-line @eslint-react/no-array-index-key -- Roll results are immutable and rendered in order. */
            <Fragment key={index}>
              {index > 0 && ' + '}
              <Round dice={dice} />
            </Fragment>
          ))}{' '}
          <Result final={topLevel}>{node.value}</Result>
          {countRollNotices(intl, node).map((notice) => (
            <span key={notice} className="text-xs">
              {' '}
              ({notice})
            </span>
          ))}
        </>
      ) : (
        <span>= ??</span>
      )}
    </RollBox>
  );
});

EntityExprCountRoll.displayName = 'EntityExprCountRoll';
