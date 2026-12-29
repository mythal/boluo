import Whisper from '@boluo/icons/Whisper';
import { useQueryAppSettings } from '@boluo/hooks/useQueryAppSettings';
import { Button } from '@boluo/ui/Button';
import { Avatar } from '@boluo/ui/users/Avatar';
import { useAtomValue, useSetAtom } from 'jotai';
import { type FC, type RefObject, useMemo } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { type WhisperMatch, whisperTargetHints } from '../../characters/whisperTargets';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { useLoadReadings } from '../../hooks/useLoadReadings';
import { useHasPausedTyping } from '../../hooks/useHasPausedTyping';
import { useMarkSuggestionsSeen } from '../../hooks/useMarkSuggestionsSeen';
import { nameReaderAtom } from '../../state/name-reader';
import { useShownComposeHelp } from '../../hooks/useShownComposeHelp';
import { CharacterMiniPortrait } from '../pane-character/CharacterMiniPortrait';
import { AbbreviationWithKey, SpaceKey } from './CompletionHint';
import { ComposePopover, useTextAreaPopover } from './ComposePopover';

const MAX_CANDIDATES = 8;
// Without targets, only the Master is whispered to, and the message follows right away.
const UNOPENED_LIST_DELAY_MS = 250;

interface Props {
  anchorRef: RefObject<HTMLElement | null>;
}

const WhisperTargetPopoverContent: FC<Props & { match: WhisperMatch }> = ({ match, anchorRef }) => {
  const intl = useIntl();
  const { data: appSettings } = useQueryAppSettings();
  const { readName } = useAtomValue(nameReaderAtom);
  const { addWhisperTargetAtom, markWhisperTargetsSeenAtom } = useChannelAtoms();
  const addTarget = useSetAtom(addWhisperTargetAtom);
  const popover = useTextAreaPopover(true, anchorRef);
  useMarkSuggestionsSeen(markWhisperTargetsSeenAtom, popover.isPositioned);
  const hints = useMemo(
    () => whisperTargetHints(match, MAX_CANDIDATES, readName),
    [match, readName],
  );
  return (
    <ComposePopover
      {...popover}
      groupLabel={intl.formatMessage({ defaultMessage: 'Whisper to …' })}
      className="WhisperTargetPopover w-72 max-w-[calc(100vw-1rem)] flex-col gap-1.5 rounded-sm shadow"
    >
      <div className="text-text-secondary flex min-h-5 items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1">
          <Whisper />
          <FormattedMessage defaultMessage="Whisper to …" />
        </span>
        {match.excludesMaster ? (
          <FormattedMessage defaultMessage="Hidden from the Master" />
        ) : !match.isAfterCommand ? (
          !match.hasAt && <FormattedMessage defaultMessage="Otherwise, the Master only" />
        ) : (
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <FormattedMessage
              defaultMessage="{key} for the Master only"
              description="Press a key to whisper to nobody else"
              values={{ key: <SpaceKey /> }}
            />
          </span>
        )}
      </div>
      {hints.map(({ candidate, typed }) => {
        const { user, character, name } = candidate;
        const { username } = user;
        const avatar = (
          <Avatar
            id={user.id}
            name={user.nickname}
            avatarId={user.avatarId}
            mediaUrls={appSettings}
            size="2rem"
            className="rounded-sm"
          />
        );
        const isSelected = candidate === match.selected;
        const isPlaying = name !== username;
        return (
          <div key={username} className="flex items-center gap-2">
            <span aria-hidden className="flex shrink-0">
              {character == null ? (
                avatar
              ) : (
                <CharacterMiniPortrait
                  character={character}
                  fallback={avatar}
                  sizeClassName="h-8 w-8"
                />
              )}
            </span>
            <Button
              small
              on={isSelected}
              onClick={() => addTarget(candidate)}
              className="min-h-8 min-w-0 grow justify-start"
            >
              <span className="max-w-[60%] shrink-0 truncate text-left">
                {isPlaying ? name : user.nickname}
              </span>
              <span className="text-text-secondary min-w-0 truncate text-xs">@{username}</span>
              {typed != null && (
                <span className="ml-auto flex shrink-0 items-center">
                  <AbbreviationWithKey
                    abbreviation={typed}
                    query={match.query}
                    confirmingKey=";"
                    isOnlyKeyLeft={isSelected}
                  />
                </span>
              )}
            </Button>
          </div>
        );
      })}
    </ComposePopover>
  );
};

const DelayedWhisperTargetPopover: FC<Props & { match: WhisperMatch }> = ({ match, anchorRef }) => {
  const isDelayOver = useHasPausedTyping('', UNOPENED_LIST_DELAY_MS);
  if (!isDelayOver && !match.hasAt) return null;
  return <WhisperTargetPopoverContent match={match} anchorRef={anchorRef} />;
};

export const WhisperTargetPopover: FC<Props> = ({ anchorRef }) => {
  const { whisperNeedsReadingsAtom } = useChannelAtoms();
  useLoadReadings(useAtomValue(whisperNeedsReadingsAtom));
  const help = useShownComposeHelp('Whisper');
  if (help == null) return null;
  return <DelayedWhisperTargetPopover match={help.match} anchorRef={anchorRef} />;
};
