import type { DocumentMetadata } from '@boluo/api';
import { post } from '@boluo/api-browser';
import { type GridMap, gridMapImageFileName } from '@boluo/grid-map';
import { renderGridMapImage } from '@boluo/grid-map/editor';
import { useQueryChannelList } from '@boluo/hooks/useQueryChannelList';
import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import PaperPlane from '@boluo/icons/PaperPlane';
import { explainError } from '@boluo/locale/errors';
import { Button } from '@boluo/ui/Button';
import { Field, FieldError } from '@boluo/ui/Field';
import Icon from '@boluo/ui/Icon';
import { Select } from '@boluo/ui/Select';
import { TextInput } from '@boluo/ui/TextInput';
import { useAtomValue } from 'jotai';
import { type FC, type SubmitEvent, useEffect, useMemo, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useIsMobileViewport } from '../../breakpoint';
import { STALLED_AFTER_MS } from '../../documents/transport';
import { captureException } from '../../error';
import { TWEMOJI_BASE_URL } from '../../grid-maps/download';
import {
  buildMapSnapshotMessage,
  inferSnapshotChannelId,
  isUncertainSendError,
  sortSnapshotChannels,
} from '../../grid-maps/sendSnapshot';
import { formatMediaError, upload, validateMedia } from '../../media';
import {
  desktopVisibleChannelIdsAtom,
  mobileVisibleChannelIdsAtom,
  openChannelIdsAtom,
} from '../../state/view.atoms';

interface Props {
  document: DocumentMetadata;
  readLocalMap: () => GridMap;
  gmMode: boolean;
  is3D: boolean;
  onPostingChange?: (posting: boolean) => void;
  onClose: () => void;
}

export const SendMapToChannelForm: FC<Props> = ({
  document,
  readLocalMap,
  gmMode,
  is3D,
  onPostingChange,
  onClose,
}) => {
  const intl = useIntl();
  const isMobile = useIsMobileViewport();
  const desktopVisibleChannelIds = useAtomValue(desktopVisibleChannelIdsAtom);
  const mobileVisibleChannelIds = useAtomValue(mobileVisibleChannelIdsAtom);
  const openChannelIds = useAtomValue(openChannelIdsAtom);
  const visibleChannelIds = isMobile ? mobileVisibleChannelIds : desktopVisibleChannelIds;
  const { data: channelList } = useQueryChannelList(document.spaceId);
  const { data: currentUser } = useQueryCurrentUser();

  const joinedChannels = useMemo(
    () =>
      sortSnapshotChannels(
        (channelList ?? []).filter(({ channel, member }) => member != null && !channel.isArchived),
        visibleChannelIds,
        openChannelIds,
      ),
    [channelList, openChannelIds, visibleChannelIds],
  );
  const inferredChannelId = useMemo(
    () =>
      inferSnapshotChannelId({
        accessChannelId: document.accessChannelId,
        joinedChannels,
        visibleChannelIds,
      }),
    [document.accessChannelId, joinedChannels, visibleChannelIds],
  );

  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null);
  const channelId = selectedChannelId ?? inferredChannelId;
  const [caption, setCaption] = useState('');
  const [sendPhase, setSendPhase] = useState<'uploading' | 'posting' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const isBusy = sendPhase !== null;
  const canCancel = sendPhase !== 'posting';

  const handleCancel = () => {
    if (!canCancel) return;
    abortRef.current?.abort();
    abortRef.current = null;
    onClose();
  };

  const selectedEntry = joinedChannels.find(({ channel }) => channel.id === channelId);
  const canSend = !isBusy && selectedEntry != null && currentUser != null;

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSend || selectedEntry == null || currentUser == null) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setSendPhase('uploading');
    setError(null);
    try {
      const fallbackTitle = intl.formatMessage({ defaultMessage: 'Map' });
      const resolvedTitle = document.title.trim() || fallbackTitle;
      const blob = await renderGridMapImage(readLocalMap(), {
        twemojiBaseUrl: TWEMOJI_BASE_URL,
        gmMode: false,
        includeNotes: false,
      });
      if (controller.signal.aborted) return;
      const file = new File([blob], gridMapImageFileName(resolvedTitle, new Date()), {
        type: 'image/png',
      });
      const validated = validateMedia(file);
      if (validated.isErr) {
        setError(formatMediaError(intl, validated.err));
        return;
      }
      const uploaded = await upload(file, 'message', { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (uploaded.isErr) {
        setError(
          'type' in uploaded.err && uploaded.err.type === 'MEDIA_VALIDATION_ERROR'
            ? formatMediaError(intl, uploaded.err.err)
            : intl.formatMessage({ defaultMessage: 'Failed to send.' }),
        );
        return;
      }

      abortRef.current = null;
      setSendPhase('posting');
      onPostingChange?.(true);

      const { channel, member } = selectedEntry;
      const inGame = channel.type === 'IN_GAME';
      const name =
        (inGame && member?.characterName.trim()) || currentUser.nickname || currentUser.username;
      const built = buildMapSnapshotMessage({
        spaceId: document.spaceId,
        documentId: document.id,
        title: document.title,
        fallbackTitle,
        accessPolicy: document.accessPolicy,
        accessChannelId: document.accessChannelId,
        targetChannelId: channel.id,
        rawCaption: caption,
        origin: window.location.origin,
      });

      const sent = await post(
        '/messages/send',
        null,
        {
          channelId: channel.id,
          spaceId: document.spaceId,
          name,
          characterId: null,
          portraitId: null,
          inGame,
          text: built.text,
          entities: built.entities,
          mediaId: uploaded.some.mediaId,
        },
        { stalledAfterMs: STALLED_AFTER_MS },
      );
      if (sent.isErr) {
        setError(
          isUncertainSendError(sent.err.code)
            ? intl.formatMessage({
                defaultMessage:
                  'The snapshot may have been sent. Check the channel before trying again.',
              })
            : explainError(intl, sent.err),
        );
        return;
      }
      onClose();
    } catch (caught) {
      if (controller.signal.aborted) return;
      captureException(caught);
      setError(intl.formatMessage({ defaultMessage: 'Failed to send.' }));
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setSendPhase(null);
      onPostingChange?.(false);
    }
  };

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing && canCancel) {
          event.preventDefault();
          event.stopPropagation();
          handleCancel();
        }
      }}
      className="px-pane flex flex-col gap-2.5 pt-1 pb-3 text-sm"
    >
      <div className="text-text-primary flex items-center gap-1.5 font-semibold">
        <Icon icon={PaperPlane} />
        <h3>
          <FormattedMessage defaultMessage="Send snapshot to channel" />
        </h3>
      </div>

      <div className="grid gap-2.5 @lg:grid-cols-[14rem_minmax(0,1fr)]">
        <Field small label={<FormattedMessage defaultMessage="Channel" />}>
          {(control) => (
            <Select
              {...control}
              value={channelId}
              disabled={isBusy || joinedChannels.length === 0}
              className="text-sm"
              onChange={(event) => setSelectedChannelId(event.target.value)}
            >
              <option value="">
                {joinedChannels.length === 0
                  ? intl.formatMessage({ defaultMessage: 'No joined channels' })
                  : intl.formatMessage({ defaultMessage: 'Choose a channel…' })}
              </option>
              {joinedChannels.map(({ channel }) => (
                <option key={channel.id} value={channel.id}>
                  #{channel.name}
                </option>
              ))}
            </Select>
          )}
        </Field>

        <Field small label={<FormattedMessage defaultMessage="Caption (optional)" />}>
          {(control) => (
            <TextInput
              {...control}
              small
              autoFocus={channelId !== ''}
              value={caption}
              disabled={isBusy}
              placeholder={document.title}
              onChange={(event) => setCaption(event.target.value)}
              className="w-full"
            />
          )}
        </Field>
      </div>

      {error != null && <FieldError small>{error}</FieldError>}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {(gmMode || is3D) && (
          <p className="text-text-secondary mr-auto text-xs">
            <FormattedMessage defaultMessage="A 2D player-view snapshot will be sent." />
          </p>
        )}
        <Button small disabled={!canCancel} onClick={handleCancel}>
          <FormattedMessage defaultMessage="Cancel" />
        </Button>
        <Button small variant="primary" type="submit" disabled={!canSend}>
          <Icon icon={PaperPlane} />
          <FormattedMessage defaultMessage="Send" />
        </Button>
      </div>
    </form>
  );
};
