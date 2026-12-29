import { Button } from '@boluo/ui/Button';
import { Kbd } from '@boluo/ui/Kbd';
import clsx from 'clsx';
import { useAtomValue, useSetAtom } from 'jotai';
import { type FC, type RefObject } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { shownStates, type StateMatch, type StateSuggestion } from '../../counters/stateCompletion';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { useHasPausedTyping } from '../../hooks/useHasPausedTyping';
import { useMarkSuggestionsSeen } from '../../hooks/useMarkSuggestionsSeen';
import { useLoadReadings } from '../../hooks/useLoadReadings';
import { usePortrayableCharacters } from '../../hooks/usePortrayableCharacters';
import { useShownComposeHelp } from '../../hooks/useShownComposeHelp';
import {
  AbbreviationHint,
  AlternatingConfirmingKeys,
  ConfirmingKey,
  SpaceKey,
} from './CompletionHint';
import { ComposePopover, useTextAreaPopover } from './ComposePopover';

const DELAY_MS = 250;

interface Props {
  spaceId: string;
  anchorRef: RefObject<HTMLElement | null>;
}

const StateButton: FC<{ match: StateMatch; state: StateSuggestion }> = ({ match, state }) => {
  const { completeStateAtom, stateHintsAtom } = useChannelAtoms();
  const completeState = useSetAtom(completeStateAtom);
  const hint = useAtomValue(stateHintsAtom).get(state.key);
  const { query, selected, input } = match;
  const { key, name, value, max } = state;
  const isSelected = state === selected;
  const isTyped = key.toLowerCase().startsWith(query.toLowerCase());
  return (
    <Button
      small
      on={isSelected}
      onClick={() => completeState(key)}
      className="min-h-8 min-w-0 justify-start"
    >
      <span className="min-w-0 shrink-[99] truncate">
        {isTyped && <b>{key.slice(0, query.length)}</b>}
        {isTyped ? key.slice(query.length) : key}
      </span>
      {name !== key && (
        <span className="text-text-secondary min-w-0 shrink-[9999] truncate text-xs">{name}</span>
      )}
      <span
        className={clsx('text-text-secondary shrink-0 tabular-nums', query === '' && 'ml-auto')}
      >
        {value}
        {max != null && `/${max}`}
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-1 empty:hidden">
        {hint != null && <AbbreviationHint abbreviation={hint} query={query} />}
        {isSelected &&
          (input.closingBrace == null ? (
            <ConfirmingKey isOnlyKeyLeft>
              <SpaceKey />
            </ConfirmingKey>
          ) : (
            <AlternatingConfirmingKeys
              first={<SpaceKey />}
              second={
                <Kbd variant="small" bold>
                  {input.closingBrace}
                </Kbd>
              }
            />
          ))}
      </span>
    </Button>
  );
};

const StatePopoverContent: FC<Props & { match: StateMatch }> = ({ match, spaceId, anchorRef }) => {
  const intl = useIntl();
  const { speakerCountersAtom, markStatesSeenAtom } = useChannelAtoms();
  const counters = useAtomValue(speakerCountersAtom);
  const { characters } = usePortrayableCharacters(spaceId);
  const hasPausedTyping = useHasPausedTyping(match.source, DELAY_MS);
  const popover = useTextAreaPopover(hasPausedTyping, anchorRef);
  useMarkSuggestionsSeen(markStatesSeenAtom, hasPausedTyping && popover.isPositioned);
  if (!hasPausedTyping || counters.type !== 'Ready') return null;

  const character = characters?.find(({ scopeId }) => scopeId === counters.scopeId);
  const states = shownStates(match);
  const isFiltered = match.query !== '';
  return (
    <ComposePopover
      {...popover}
      groupLabel={intl.formatMessage({ defaultMessage: 'Character states' })}
      className={clsx(
        'StatePopover max-w-[calc(100vw-1rem)] flex-col gap-1.5 rounded-sm shadow',
        isFiltered ? 'w-64' : 'w-80',
      )}
    >
      {!isFiltered && (
        <div className="text-text-secondary flex items-center justify-between gap-2 text-xs">
          <span className="min-w-0 truncate">
            {character == null ? (
              <FormattedMessage defaultMessage="Character states" />
            ) : (
              <FormattedMessage
                defaultMessage="States of {name}"
                values={{ name: character.name }}
              />
            )}
          </span>
          {match.states.length > states.length && (
            <span className="shrink-0">
              <FormattedMessage
                defaultMessage="{count} in total"
                description="How many states there are, when only some are listed"
                values={{ count: match.states.length }}
              />
            </span>
          )}
        </div>
      )}
      <div className={clsx('grid gap-1.5', isFiltered ? 'grid-cols-1' : 'grid-cols-2')}>
        {states.map((state) => (
          <StateButton key={state.key} match={match} state={state} />
        ))}
      </div>
    </ComposePopover>
  );
};

export const StatePopover: FC<Props> = (props) => {
  const { stateNeedsReadingsAtom } = useChannelAtoms();
  useLoadReadings(useAtomValue(stateNeedsReadingsAtom));
  const help = useShownComposeHelp('State');
  if (help == null) return null;
  return <StatePopoverContent {...props} match={help.match} />;
};
