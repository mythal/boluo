import { areScopeEntriesValidating, refreshEntries } from '../../entries/cache';
import { matchesMessageComponentHistory } from '../../entries/useMessageComponentHistory';
import {
  type Character,
  type NewMessage,
  type EditMessage,
  type MemberWithUser,
  type EditMessageAttribution,
} from '@boluo/api';
import { patch, post } from '@boluo/api-browser';
import { useStore } from 'jotai';
import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { useChannelId } from '../../hooks/useChannelId';
import { useQueryChannelMembers } from '@boluo/hooks/useQueryChannelMembers';
import { parseModifiers, needsVariableEnvironment } from '@boluo/interpreter';
import { upload, type UploadError } from '../../media';
import { type ComposeActionUnion } from '../../state/compose.actions';
import { useDefaultInGame } from '../../hooks/useDefaultInGame';
import { recordWarn } from '../../error';
import { type ChatActionUnion } from '../../state/chat.actions';
import { chatAtom } from '../../state/chat.atoms';
import { timeout } from '@boluo/utils/async';
import { type FailTo } from '../../state/channel.types';
import { useIntl } from 'react-intl';
import { useSetBanner } from '../../hooks/useBanner';
import { useShelveOrphanedEdit } from '../../hooks/useShelveOrphanedEdit';
import { useMember } from '../../hooks/useMember';
import {
  discardSentDraftsInWorker,
  saveDraftInWorker,
} from '../../state/compose-backup.worker-client';
import { useChannelCharacterName } from '../../hooks/useChannelCharacter';
import {
  createCharacterResolver,
  fetchPortrayableCharacters,
  portrayableCharactersKey,
  usePortrayableCharacters,
} from '../../hooks/usePortrayableCharacters';
import { selectedPortraitIdForCharacter } from '../../state/characterPortraitSelection';
import { resolveSpeaker } from '../../characters/resolveSpeaker';
import { hasBlockingComposeIssue } from '../../state/compose-issues';
import { composeIssueMessage } from '../compose/feedback';
import { recentCharacterIdsAtomFamily } from '../../characters/recentCharacters';
import { recentStateKeysAtomFamily, usedStateKeys } from '../../counters/recent-states';
import { calledPresetKeys, recentPresetKeysAtomFamily } from '../../presets/recentPresets';

import { useSWRConfig } from 'swr';
import { commitCounterBatch, commitCounterMessage } from '../../counters/api';
import { resolveCounterTarget } from '../../counters/useComposeCountersAtom';
import { prepareCounterMessage } from '../../counters/prepare-message';
import { waitForEditPermission } from '../../counters/wait-for-edit-permission';
import { commandIssueMessage } from '../../counters/feedback';
import { loadScopeEntries } from '../../entries/scope-entries';
import { readCachedSharedScope } from '../../scopes/space-scopes';
import { scriptOutcome, scriptRunner } from '../../script-rolls/script-runs';
import { loadSpacePresets } from '../../presets/useSpacePresetsAtom';

const SEND_TIMEOUT = 8000;

const withSendTimeout = async <T,>(task: Promise<T>): Promise<T> => {
  const result = await Promise.race([task, timeout(SEND_TIMEOUT)]);
  if (result === 'TIMEOUT') throw new Error('Loading timed out before sending');
  return result;
};

const loadEntriesForSend = (spaceId: string, scopeId: string) =>
  withSendTimeout(loadScopeEntries(spaceId, scopeId));

const commitCounterBatchWithTimeout: typeof commitCounterBatch = async (batch) => {
  const result = await Promise.race([commitCounterBatch(batch), timeout(SEND_TIMEOUT)]);
  return result === 'TIMEOUT' ? 'WriteFailed' : result;
};

export const useSend = () => {
  const channelId = useChannelId();
  const defaultInGame = useDefaultInGame();
  const intl = useIntl();
  const {
    composeAtom,
    composeIssuesAtom,
    countersStateAtom,
    spacePresetsAtom,
    callablePresetsAtom,
    defaultDiceFaceRef,
    sendingAtom,
    followBottomRequestAtom,
    draftIndentAtom,
  } = useChannelAtoms();
  const store = useStore();

  const myMember = useMember();
  const channelCharacterName = useChannelCharacterName(myMember);
  const { resolve, characters } = usePortrayableCharacters(myMember?.space.spaceId);
  const { data: queryChannelMembers } = useQueryChannelMembers(channelId, myMember?.space.spaceId);
  const channelMembersMap: Map<string, MemberWithUser> = useMemo(() => {
    if (queryChannelMembers == null) return new Map<string, MemberWithUser>();
    return new Map(queryChannelMembers.members.map((member) => [member.user.username, member]));
  }, [queryChannelMembers]);
  const channelMembersMapRef = useRef(channelMembersMap);
  useLayoutEffect(() => {
    channelMembersMapRef.current = channelMembersMap;
  });

  const setBanner = useSetBanner();
  const shelveOrphanedEdit = useShelveOrphanedEdit();
  const { mutate, cache } = useSWRConfig();

  const send = useCallback(async () => {
    const sendStartTime = Date.now();
    if (myMember == null) {
      recordWarn('Can not find current user in channel');
      setBanner({
        level: 'ERROR',
        content: intl.formatMessage({
          defaultMessage: 'Can not send message, please check if you are in the channel.',
        }),
      });
      return;
    }
    const nickname = myMember.user.nickname;
    const composeState = store.get(composeAtom);
    const composeDispatch = (action: ComposeActionUnion) => store.set(composeAtom, action);
    const chatDispatch = (action: ChatActionUnion) => store.set(chatAtom, action);

    if (shelveOrphanedEdit()) return;

    const modifiers = parseModifiers(composeState.source);
    const asTarget = modifiers.asTarget;
    const parsedInGame = modifiers.inGame ? modifiers.inGame.inGame : null;
    const counterTargetOptions = {
      target: asTarget,
      channelCharacterId: myMember.channel.characterId,
      originalMessageAttribution: composeState.originalMessageAttribution,
      defaultInGame,
      parsedInGame,
    };
    const { hasTarget } = resolveCounterTarget({ ...counterTargetOptions, characters: [] });
    const needsTargetCharacter =
      asTarget?.type === 'CharacterReference' ||
      (hasTarget && needsVariableEnvironment(composeState.source));
    let availableCharacters = characters;
    let resolveCharacter = resolve;
    let characterLoadFailed = false;
    if (availableCharacters == null && needsTargetCharacter) {
      const fetched = await Promise.race([
        fetchPortrayableCharacters(myMember.space.spaceId),
        timeout(SEND_TIMEOUT),
      ]);
      if (fetched === 'TIMEOUT' || !fetched.isOk) {
        if (asTarget?.type === 'CharacterReference') {
          setBanner({
            level: 'ERROR',
            content: composeIssueMessage(intl, {
              type: 'CharacterReferenceUnavailable',
              identifier: asTarget.identifier,
              reason: 'Error',
            }),
          });
          return;
        }
        characterLoadFailed = true;
      } else {
        const fetchedCharacters = fetched.some;
        const sharedCharacters = await mutate(
          portrayableCharactersKey(myMember.space.spaceId),
          (current: Character[] | undefined) => current ?? fetchedCharacters,
          { revalidate: false },
        );
        availableCharacters = sharedCharacters ?? fetchedCharacters;
        resolveCharacter = createCharacterResolver(availableCharacters);
      }
    }
    const { speaker, issue: speakerIssue } = resolveSpeaker({
      nickname,
      defaultInGame,
      parsedInGame,
      asTarget,
      originalMessageAttribution: composeState.originalMessageAttribution,
      channelCharacterId: myMember.channel.characterId,
      channelCharacterName,
      resolveCharacter,
    });
    if (speakerIssue != null) {
      setBanner({ level: 'ERROR', content: composeIssueMessage(intl, speakerIssue) });
      return;
    }
    const { character } = resolveCounterTarget({
      ...counterTargetOptions,
      characters: availableCharacters ?? [],
    });
    const countersState = store.get(countersStateAtom);
    const needsCounterRefresh =
      countersState.type === 'Error' ||
      (countersState.type === 'Ready' && countersState.lastRefreshFailed);
    const cachedEntries =
      countersState.type === 'Ready' &&
      !countersState.isRefreshing &&
      !countersState.lastRefreshFailed &&
      countersState.scopeId === character?.scopeId &&
      !areScopeEntriesValidating(cache, myMember.space.spaceId, character.scopeId)
        ? countersState.entries
        : undefined;
    const prepared = await prepareCounterMessage({
      source: composeState.source,
      editing: composeState.edit != null,
      spaceId: myMember.space.spaceId,
      character: characterLoadFailed ? 'LoadFailed' : character,
      defaultDiceFace: defaultDiceFaceRef.current,
      cachedEntries,
      staleEntries:
        countersState.type === 'Ready' && countersState.scopeId === character?.scopeId
          ? countersState.entries
          : undefined,
      loadEntries: loadEntriesForSend,
      spacePresets: store.get(spacePresetsAtom),
      loadSpacePresets: () =>
        withSendTimeout(
          loadSpacePresets(
            myMember.space.spaceId,
            readCachedSharedScope(cache, myMember.space.spaceId)?.scope.id,
          ),
        ),
      loadCanEdit: () => {
        if (character == null) return Promise.resolve(null);
        const { scopeId } = character;
        // Without this, a state that failed to load would stay so while waiting.
        if (countersState.type === 'Error') {
          void refreshEntries(mutate, myMember.space.spaceId, scopeId);
        }
        return waitForEditPermission(store, countersStateAtom, scopeId, SEND_TIMEOUT);
      },
      scripts: {
        // The download goes on after the timeout, so sending again may work.
        prepare: async (scriptAssetId) => {
          const { spaceId } = myMember.space;
          const missing = await Promise.race([
            scriptRunner.prepare({ spaceId, scriptAssetId }),
            timeout(SEND_TIMEOUT),
          ]);
          return missing === 'TIMEOUT' ? 'Engine' : missing;
        },
        run: (node) => scriptOutcome(myMember.space.spaceId, node),
      },
    });
    if (prepared.type === 'Error') {
      setBanner({ level: 'ERROR', content: commandIssueMessage(intl, prepared.error) });
      return;
    }
    if (needsCounterRefresh && character != null) {
      void refreshEntries(mutate, myMember.space.spaceId, character.scopeId);
    }
    // Do not clear a newer draft after waiting for counter data.
    const currentCompose = store.get(composeAtom);
    if (
      currentCompose.source !== composeState.source ||
      currentCompose.previewId !== composeState.previewId ||
      currentCompose.media !== composeState.media ||
      currentCompose.edit !== composeState.edit ||
      currentCompose.selectedCharacterPortrait !== composeState.selectedCharacterPortrait
    ) {
      setBanner({
        level: 'WARNING',
        content: intl.formatMessage({
          defaultMessage: 'Your input changed while preparing the message. Please send again.',
        }),
      });
      return;
    }
    const parsedForSend = prepared.parsed;
    const counterBatch = prepared.batch;
    const { text, entities, whisper } = parsedForSend;
    const { byName, variables } = store.get(callablePresetsAtom);
    const usedPresetKeys = calledPresetKeys(composeState.source, byName, variables);
    const usedStates =
      countersState.type === 'Ready' ? usedStateKeys(parsedForSend, countersState.entries) : [];
    const collapseCharacterReference =
      parsedForSend.asTarget?.type === 'CharacterReference' &&
      myMember.channel.characterId != null &&
      speaker.characterId === myMember.channel.characterId;
    // `sent` releases the indent held by the draft.
    const { indent } = store.get(draftIndentAtom);
    composeDispatch({
      type: 'sent',
      payload: { edit: composeState.edit != null, collapseCharacterReference },
    });
    const composeStateAfterSent = store.get(composeAtom);
    const { inGame, name, characterId, color: speakerColor } = speaker;
    const selectedPortraitId = selectedPortraitIdForCharacter(
      characterId,
      composeState.selectedCharacterPortrait,
    );
    const portraitId =
      selectedPortraitId ??
      (speaker.source === 'Editing' && characterId != null ? (speaker.portraitId ?? null) : null);
    const speakerPresentation = {
      name,
      characterId,
      portraitId,
      inGame,
      color: speakerColor ?? '',
    };
    if (composeState.edit == null) {
      // Do not wait for the server, as the next message may be written before it answers.
      const recentKey = { spaceId: myMember.space.spaceId, userId: myMember.user.id };
      if (characterId != null) store.set(recentCharacterIdsAtomFamily(recentKey), [characterId]);
      store.set(recentPresetKeysAtomFamily(recentKey), usedPresetKeys);
      store.set(recentStateKeysAtomFamily(recentKey), usedStates);
      const usernameListToUserIdList = (usernames: string[]): string[] => {
        if (channelMembersMapRef.current.size === 0 || usernames.length === 0) {
          return [];
        }
        return usernames.flatMap((username) => {
          const member = channelMembersMapRef.current.get(username);
          if (member == null) return [];
          return [member.user.id];
        });
      };
      const newMessage: NewMessage = {
        messageId: null,
        previewId: composeState.previewId,
        channelId,
        spaceId: myMember.space.spaceId,
        name,
        characterId,
        portraitId,
        text,
        entities,
        inGame,
        isAction: parsedForSend.isAction,
        color: speakerColor,
        whisperToUsers: whisper ? usernameListToUserIdList(whisper.usernames) : undefined,
        whisperExcludesMaster: whisper?.excludesMaster,
        indent,
      };
      const attachment = composeState.media instanceof File ? composeState.media : null;
      const markSending = () =>
        chatDispatch({
          type: 'messageSending',
          payload: {
            channelId,
            newMessage,
            sender: { id: myMember.user.id, isMaster: myMember.channel.isMaster },
            sendTime: sendStartTime,
            media: newMessage.mediaId == null ? attachment : null,
            composeState,
          },
        });
      const failSending = (onUpload?: UploadError) => {
        chatDispatch({
          type: 'fail',
          payload: {
            failTo: { type: 'SEND', onUpload, retry: () => void deliver() },
            key: composeState.previewId,
          },
        });
        saveDraftInWorker(channelId, composeState.previewId, composeState.source);
      };
      const deliver = async () => {
        markSending();
        if (attachment != null && newMessage.mediaId == null) {
          const uploaded = await upload(attachment, 'message');
          if (!uploaded.isOk) {
            failSending(uploaded.err);
            return;
          }
          newMessage.mediaId = uploaded.some.mediaId;
          markSending();
        }
        const result = await Promise.race([
          post('/messages/send', null, newMessage),
          timeout(SEND_TIMEOUT),
        ]);
        if (result === 'TIMEOUT' || !result.isOk) {
          failSending();
          return;
        }
        discardSentDraftsInWorker(channelId, composeState.previewId, composeState.source);
        if (counterBatch == null) return;
        const committed = await commitCounterMessage(counterBatch, result.some, {
          commit: commitCounterBatchWithTimeout,
          reload: loadEntriesForSend,
        });
        if (committed !== 'Applied') {
          setBanner({
            level: 'ERROR',
            content: intl.formatMessage({
              defaultMessage:
                'The message was sent, but the counter update could not be confirmed. Check .st before trying again.',
            }),
          });
        }
        void Promise.allSettled([
          refreshEntries(mutate, counterBatch.spaceId, counterBatch.scopeId),
          mutate(matchesMessageComponentHistory(counterBatch.spaceId, result.some.id)),
        ]);
      };
      const delivery = deliver();
      store.set(followBottomRequestAtom, (request) => request + 1);
      await delivery;
      return;
    }

    const originalAttribution = composeState.originalMessageAttribution;
    const attributionUnchanged =
      originalAttribution != null &&
      originalAttribution.name === name &&
      originalAttribution.characterId === characterId &&
      originalAttribution.portraitId === portraitId &&
      originalAttribution.inGame === inGame &&
      originalAttribution.color === speakerPresentation.color;
    let attribution: EditMessageAttribution | null | undefined;
    if (attributionUnchanged) {
      attribution = undefined;
    } else if (characterId == null) {
      attribution = {
        type: 'custom',
        name,
        color: speakerPresentation.color,
        inGame,
      };
    } else {
      attribution = {
        type: 'character',
        characterId,
        portraitId,
      };
    }
    const editMessage: EditMessage = {
      spaceId: myMember.space.spaceId,
      messageId: composeState.previewId,
      attribution,
      text,
      entities,
      isAction: parsedForSend.isAction,
      mediaId: typeof composeState.media === 'string' ? composeState.media : null,
      expectModified: composeState.edit.time,
    };
    const markEditing = (media: File | null) =>
      chatDispatch({
        type: 'messageEditing',
        payload: {
          editMessage,
          speaker: speakerPresentation,
          sendTime: sendStartTime,
          media,
          composeState,
        },
      });
    const failEditing = (onUpload?: UploadError) => {
      const { messageId } = editMessage;
      const optimisticEdit =
        store.get(chatAtom).channels[channelId]?.optimisticMessageMap[messageId];
      if (optimisticEdit?.item.timestamp !== sendStartTime) return;

      chatDispatch({
        type: 'fail',
        payload: { failTo: { type: 'EDIT', onUpload }, key: messageId, timestamp: sendStartTime },
      });
      const canRestoreEdit = store.get(composeAtom) === composeStateAfterSent;
      if (canRestoreEdit) {
        composeDispatch({ type: 'restoreFailedEdit', payload: composeState });
      } else if (composeState.source.trim() !== '') {
        saveDraftInWorker(channelId, composeState.previewId, composeState.source);
      }
      setBanner({
        level: 'WARNING',
        content: canRestoreEdit
          ? intl.formatMessage({
              defaultMessage: 'The edit could not be submitted. Your edits have been restored.',
            })
          : intl.formatMessage({
              defaultMessage:
                'The edit could not be submitted. Your edits have been saved as a draft.',
            }),
      });
    };
    if (composeState.media instanceof File) {
      markEditing(composeState.media);
      const uploaded = await upload(composeState.media, 'message');
      if (!uploaded.isOk) {
        failEditing(uploaded.err);
        return;
      }
      editMessage.mediaId = uploaded.some.mediaId;
    }
    markEditing(null);
    const result = await Promise.race([
      patch('/messages/edit', null, editMessage),
      timeout(SEND_TIMEOUT),
    ]);
    if (result !== 'TIMEOUT' && !result.isOk && result.err.code === 'CONFLICT') {
      chatDispatch({
        type: 'removeOptimisticMessage',
        payload: { id: editMessage.messageId, timestamp: sendStartTime },
      });
      if (composeState.source.trim() !== '') {
        saveDraftInWorker(channelId, composeState.previewId, composeState.source);
      }
      setBanner({
        level: 'WARNING',
        content: intl.formatMessage({
          defaultMessage:
            'This message was edited elsewhere before your edit was submitted. Your edits have been saved as a draft.',
        }),
      });
    } else if (result === 'TIMEOUT' || !result.isOk) {
      failEditing();
    }
  }, [
    myMember,
    channelCharacterName,
    resolve,
    characters,
    countersStateAtom,
    spacePresetsAtom,
    callablePresetsAtom,
    cache,
    mutate,
    store,
    composeAtom,
    defaultDiceFaceRef,
    defaultInGame,
    setBanner,
    shelveOrphanedEdit,
    intl,
    channelId,
    followBottomRequestAtom,
    draftIndentAtom,
  ]);

  return useCallback(async () => {
    if (hasBlockingComposeIssue(store.get(composeIssuesAtom))) return;
    store.set(sendingAtom, true);
    try {
      await send();
    } catch (error) {
      recordWarn('Could not send message', { error });
      setBanner({
        level: 'ERROR',
        content: intl.formatMessage({
          defaultMessage: 'Could not send message. Please try again.',
        }),
      });
    } finally {
      store.set(sendingAtom, false);
    }
  }, [send, store, composeIssuesAtom, sendingAtom, setBanner, intl]);
};
