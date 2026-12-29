import { formatRollFormula } from '@boluo/interpreter';
import HelpCircle from '@boluo/icons/HelpCircle';
import { Button } from '@boluo/ui/Button';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { Tooltip } from '@boluo/ui/Tooltip';
import clsx from 'clsx';
import { useAtomValue, useSetAtom } from 'jotai';
import { type FC, type ReactNode, type RefObject } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { useHasPausedTyping } from '../../hooks/useHasPausedTyping';
import { useLoadReadings } from '../../hooks/useLoadReadings';
import { useOpenPane } from '../../hooks/useOpenPane';
import {
  type CommandMatch,
  type CommandName,
  shownPresets,
} from '../../interpreter/commandCompletion';
import type { PresetSuggestion } from '../../presets/lookup';
import { useShownComposeHelp } from '../../hooks/useShownComposeHelp';
import { AbbreviationHint, ConfirmingKey, SpaceKey } from './CompletionHint';
import { ComposePopover, useTextAreaPopover } from './ComposePopover';

// Long enough for an ellipsis or a familiar command to be typed without a flash.
const DELAY_MS = 500;

const DESCRIPTIONS: Record<CommandName, ReactNode> = {
  r: <FormattedMessage defaultMessage="Roll" />,
  rh: <FormattedMessage defaultMessage="Secret roll" />,
  st: <FormattedMessage defaultMessage="Edit states" />,
  as: <FormattedMessage defaultMessage="Speak as …" />,
  me: <FormattedMessage defaultMessage="Action" />,
  h: <FormattedMessage defaultMessage="Whisper" />,
  mute: <FormattedMessage defaultMessage="Mute" />,
  out: <FormattedMessage defaultMessage="Out of Game" />,
};

const USAGES: Record<CommandName, { example: ReactNode; explanation: ReactNode }> = {
  r: {
    example: <FormattedMessage defaultMessage=".r 1d20+4 shoot" />,
    explanation: <FormattedMessage defaultMessage="Text can be added after the dice" />,
  },
  rh: {
    example: <FormattedMessage defaultMessage=".rh 1d100 search" />,
    explanation: <FormattedMessage defaultMessage="Only the Master can see the result" />,
  },
  h: {
    example: <FormattedMessage defaultMessage=".h @username; They are lying" />,
    explanation: (
      <FormattedMessage defaultMessage="Only the Master and the chosen people can see it" />
    ),
  },
  st: {
    example: '.st hp-3',
    explanation: <FormattedMessage defaultMessage="Change the states of the current character" />,
  },
  as: {
    example: <FormattedMessage defaultMessage=".as Innkeeper; Welcome!" />,
    explanation: (
      <FormattedMessage defaultMessage="Speak as a character, with a semicolon after the name" />
    ),
  },
  me: {
    example: <FormattedMessage defaultMessage=".me pushes the door open" />,
    explanation: <FormattedMessage defaultMessage="Mark as an action" />,
  },
  mute: {
    example: <FormattedMessage defaultMessage=".mute I sneak up behind him" />,
    explanation: <FormattedMessage defaultMessage="Others cannot see what you are typing" />,
  },
  out: {
    example: <FormattedMessage defaultMessage=".out I am getting some water" />,
    explanation: <FormattedMessage defaultMessage="Speak as yourself" />,
  },
};

const Usage: FC<{ example: ReactNode; explanation?: ReactNode }> = ({ example, explanation }) => (
  <div className="max-w-64 text-left">
    <div className="font-mono text-sm break-words">{example}</div>
    {explanation != null && <div className="text-xs break-words">{explanation}</div>}
  </div>
);

const PresetUsage: FC<{ preset: PresetSuggestion }> = ({ preset: { command, data } }) => (
  <Usage
    example={[command, ...data.params.map(({ name }) => name)].join(' ')}
    explanation={data.kind === 'formula' ? formatRollFormula(data.formula) : undefined}
  />
);

const CommandText: FC<{ command: string; name: string; query: string }> = ({
  command,
  name,
  query,
}) => {
  const nameStart = command.length - name.length;
  const typedEnd = nameStart + query.length;
  const isTyped = command.slice(nameStart, typedEnd).toLowerCase() === query;
  if (!isTyped) return command;
  return (
    <>
      {command.slice(0, nameStart - 1)}
      <b>{command.slice(nameStart - 1, typedEnd)}</b>
      {command.slice(typedEnd)}
    </>
  );
};

const SPEECH_COMMANDS: ReadonlySet<CommandName> = new Set(['as', 'me', 'mute', 'out']);

interface ButtonProps {
  match: CommandMatch;
  tooltipPlacement: 'left' | 'right';
}

const CommandButton: FC<
  ButtonProps & { command: string; usage: ReactNode; children: ReactNode; clue: ReactNode }
> = ({ match: { selected }, tooltipPlacement, command, usage, children, clue }) => {
  const completeCommand = useSetAtom(useChannelAtoms().completeCommandAtom);
  const isSelected = command === selected;
  return (
    <Tooltip content={usage} placement={tooltipPlacement} className="flex min-w-0">
      <Button
        small
        on={isSelected}
        onClick={() => completeCommand(command)}
        className="min-h-8 min-w-0 grow justify-start"
      >
        {children}
        <span className="ml-auto flex max-w-full min-w-0 items-center gap-1">
          {clue}
          {isSelected && (
            <ConfirmingKey isOnlyKeyLeft>
              <SpaceKey />
            </ConfirmingKey>
          )}
        </span>
      </Button>
    </Tooltip>
  );
};

const BuiltInButton: FC<ButtonProps & { name: CommandName }> = ({ name, ...props }) => (
  <CommandButton
    {...props}
    command={`.${name}`}
    usage={<Usage {...USAGES[name]} />}
    clue={
      <span className="text-text-secondary min-w-0 truncate text-xs">{DESCRIPTIONS[name]}</span>
    }
  >
    <span className="shrink-0 font-mono text-sm">
      <CommandText command={`.${name}`} name={name} query={props.match.query} />
    </span>
  </CommandButton>
);

const PresetButton: FC<ButtonProps & { preset: PresetSuggestion }> = ({ preset, ...props }) => {
  const hint = useAtomValue(useChannelAtoms().presetHintsAtom).get(preset.command);
  const { query } = props.match;
  const { command, data } = preset;
  return (
    <CommandButton
      {...props}
      command={command}
      usage={<PresetUsage preset={preset} />}
      clue={hint != null && <AbbreviationHint abbreviation={hint} query={query} />}
    >
      <span className="min-w-0 shrink-[99] truncate font-mono text-sm">
        <CommandText command={command} name={preset.key} query={query} />
      </span>
      {data.params.length > 0 && (
        <span className="text-text-secondary min-w-0 shrink-[9999] truncate text-xs">
          {data.params.map(({ name }) => name).join(' ')}
        </span>
      )}
    </CommandButton>
  );
};

const PresetDivider: FC = () => <div role="separator" className="border-border-default border-t" />;

const MatchedCommands: FC<{ match: CommandMatch }> = ({ match }) => {
  const presets = shownPresets(match);
  return (
    <>
      {match.builtIns.map((name) => (
        <BuiltInButton key={name} name={name} match={match} tooltipPlacement="right" />
      ))}
      {presets.length > 0 && <PresetDivider />}
      {presets.map((preset) => (
        <PresetButton key={preset.command} preset={preset} match={match} tooltipPlacement="right" />
      ))}
    </>
  );
};

const AllCommands: FC<{ match: CommandMatch }> = ({ match }) => {
  const openPane = useOpenPane();
  const openHelp = () => {
    const { activeElement } = document;
    if (activeElement instanceof HTMLElement) activeElement.blur();
    openPane({ type: 'HELP' });
  };
  const presets = shownPresets(match);
  const columns = [
    match.builtIns.filter((name) => !SPEECH_COMMANDS.has(name)),
    match.builtIns.filter((name) => SPEECH_COMMANDS.has(name)),
  ].filter((column) => column.length > 0);
  return (
    <>
      <div className="text-text-secondary flex items-center justify-between gap-2 text-xs">
        <FormattedMessage defaultMessage="Common commands" />
        <ButtonInline small onClick={openHelp}>
          <HelpCircle />
          <FormattedMessage defaultMessage="Help" />
        </ButtonInline>
      </div>
      <div className="flex gap-1.5">
        {columns.map((column, index) => (
          <div key={column[0]} className="flex min-w-0 flex-1 flex-col gap-1.5">
            {column.map((name) => (
              <BuiltInButton
                key={name}
                name={name}
                match={match}
                tooltipPlacement={index === 0 && columns.length > 1 ? 'left' : 'right'}
              />
            ))}
          </div>
        ))}
      </div>
      {presets.length > 0 && (
        <>
          <PresetDivider />
          <div className="text-text-secondary flex items-center justify-between gap-2 text-xs">
            <span>
              <FormattedMessage defaultMessage="Dice presets" />
            </span>
            {match.presets.length > presets.length && (
              <span>
                <FormattedMessage
                  defaultMessage="{count} in total"
                  description="How many dice presets there are, when only some are listed"
                  values={{ count: match.presets.length }}
                />
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {presets.map((preset, index) => (
              <PresetButton
                key={preset.command}
                preset={preset}
                match={match}
                tooltipPlacement={index % 2 === 0 ? 'left' : 'right'}
              />
            ))}
          </div>
        </>
      )}
    </>
  );
};

interface Props {
  anchorRef: RefObject<HTMLElement | null>;
}

const CommandPopoverContent: FC<Props & { match: CommandMatch }> = ({ match, anchorRef }) => {
  const { query } = match;
  const intl = useIntl();
  const hasPausedTyping = useHasPausedTyping(query, DELAY_MS);
  const popover = useTextAreaPopover(hasPausedTyping, anchorRef);
  if (!hasPausedTyping) return null;
  return (
    <ComposePopover
      {...popover}
      groupLabel={intl.formatMessage({ defaultMessage: 'Common commands' })}
      className={clsx(
        'CommandPopover max-w-[calc(100vw-1rem)] flex-col gap-1.5 rounded-sm shadow',
        query === '' ? 'w-80' : 'w-56',
      )}
    >
      {query === '' ? <AllCommands match={match} /> : <MatchedCommands match={match} />}
    </ComposePopover>
  );
};

export const CommandPopover: FC<Props> = ({ anchorRef }) => {
  const { commandNeedsReadingsAtom } = useChannelAtoms();
  useLoadReadings(useAtomValue(commandNeedsReadingsAtom));
  const help = useShownComposeHelp('Command');
  if (help == null) return null;
  return <CommandPopoverContent match={help.match} anchorRef={anchorRef} />;
};
