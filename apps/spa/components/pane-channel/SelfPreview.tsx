import clsx from 'clsx';
import { type MemberWithUser } from '@boluo/api';
import { useAtomValue, useSetAtom, useStore } from 'jotai';
import { selectAtom } from 'jotai/utils';
import { type FC, useCallback, useEffect, useMemo, useRef } from 'react';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { isDummySelfPreview } from '../../hooks/useChatList';
import { useMediaDrop } from '../../hooks/useMediaDrop';
import { type PreviewItem } from '../../state/channel.types';
import { type ComposeState } from '../../state/compose.reducer';
import { chatItemIndent } from './messageIndent';
import { MessageMedia } from './MessageMedia';
import { InGameIndicator } from '@boluo/ui/chat/InGameIndicator';
import { MessageIndentRuler } from '@boluo/ui/chat/MessageIndentRuler';
import { PreviewBox } from '@boluo/ui/chat/PreviewBox';
import { keepTextBoxFocused } from '../compose/keepTextBoxFocused';
import { RemoveMediaButton } from './RemoveMediaButton';
import { SelfPreviewContent } from './SelfPreviewContent';
import { SelfPreviewNameCell } from './SelfPreviewNameCell';
import { SelfPreviewToolbar, SelfPreviewToolbarSpacer } from './SelfPreviewToolbar';
import { useMessageColor } from '../../hooks/useMessageColor';
import { usePaneIsFocus } from '../../hooks/usePaneIsFocus';
import { NameEditable } from './NameEditable';
import { DisableDelay } from '@boluo/ui/Delay';
import { useSelfPreviewAutoHide } from '../../hooks/useSelfPreviewAutoHide';
import { useReadObserve } from '../../hooks/useReadObserve';
import { useIsInGameChannel } from '../../hooks/useIsInGameChannel';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useMember } from '../../hooks/useMember';
import { useChannelCharacter } from '../../hooks/useChannelCharacter';
import { usePortrayableCharacters } from '../../hooks/usePortrayableCharacters';
import { resolveSpeaker } from '../../characters/resolveSpeaker';
import { useDefaultInGame } from '../../hooks/useDefaultInGame';

type ComposeStateForSelfPreview = Pick<ComposeState, 'media' | 'originalMessageAttribution'> & {
  editMode: boolean;
};

const isEqual = (a: ComposeStateForSelfPreview, b: ComposeStateForSelfPreview) =>
  a.editMode === b.editMode &&
  a.media === b.media &&
  a.originalMessageAttribution === b.originalMessageAttribution;

const selector = ({
  edit,
  originalMessageAttribution,
  media,
}: ComposeState): ComposeStateForSelfPreview => {
  const editMode = edit != null;
  return { editMode, originalMessageAttribution, media };
};

interface Props {
  preview: PreviewItem;
  isLast: boolean;
  prevIndent?: number | null;
  nextIndent?: number | null;
}

export const SelfPreview: FC<Props> = ({
  preview,
  isLast,
  prevIndent = null,
  nextIndent = null,
}) => {
  const isFocused = usePaneIsFocus();
  const member = useMember()!;
  const isMaster =
    preview.original != null ? (preview.original.isMaster ?? false) : member.channel.isMaster;
  const indent = chatItemIndent(preview) ?? 0;
  const {
    composeAtom,
    draftIndentAtom,
    inGameAtom,
    isActionAtom,
    parsedAtom,
    selfPreviewHoverAtom,
  } = useChannelAtoms();
  const store = useStore();
  const dispatchCompose = useSetAtom(composeAtom);
  const { isManuallyLocked } = useAtomValue(draftIndentAtom);
  const setSelfPreviewHover = useSetAtom(selfPreviewHoverAtom);
  const { hidePlaceholder, hideToolbox } = useSelfPreviewAutoHide();
  const handleSelectIndent = useCallback(
    (nextIndent: number) => {
      dispatchCompose({
        type: 'setIndent',
        payload: {
          indent: nextIndent,
          inGame: store.get(draftIndentAtom).inGame,
        },
      });
    },
    [dispatchCompose, draftIndentAtom, store],
  );
  const handleUnlockIndent = useCallback(() => {
    dispatchCompose({ type: 'clearIndentLock', payload: {} });
  }, [dispatchCompose]);
  const compose: ComposeStateForSelfPreview = useAtomValue(
    useMemo(() => selectAtom(composeAtom, selector, isEqual), [composeAtom]),
  );
  const isAction = useAtomValue(isActionAtom);
  const defaultInGame = useDefaultInGame();
  const parsed = useAtomValue(parsedAtom);
  const composeInGame = useAtomValue(inGameAtom);
  const { resolve } = usePortrayableCharacters(member.space.spaceId);
  const { originalMessageAttribution, editMode, media } = compose;
  const resolvedChannelCharacter = useChannelCharacter(member, composeInGame);
  const character =
    resolvedChannelCharacter.type === 'Character' ? resolvedChannelCharacter.character : undefined;
  const channelCharacterName = resolvedChannelCharacter.name;
  const { speaker } = resolveSpeaker({
    nickname: member.user.nickname,
    defaultInGame,
    parsedInGame: parsed.inGame,
    asTarget: parsed.asTarget,
    originalMessageAttribution,
    channelCharacterId: member.channel.characterId,
    channelCharacterName,
    channelCharacter: character,
    resolveCharacter: resolve,
  });
  const inGame = speaker.inGame;
  const messageColor = speaker.color;
  const colorSeed = speaker.characterId;
  const color = useMessageColor(member.user.id, inGame, messageColor, colorSeed);
  const name = speaker.name;
  const portraitCharacterId =
    speaker.source === 'Character' || speaker.source === 'Editing' ? speaker.characterId : null;
  const originalPortraitId = speaker.source === 'Editing' ? speaker.portraitId : null;
  const nameNode = useMemo(() => {
    return (
      <NameEditable
        inGame={inGame}
        name={name}
        member={member}
        isMaster={isMaster}
        color={color}
        isPreview
        self
        portraitCharacterId={portraitCharacterId}
        originalPortraitId={originalPortraitId}
      />
    );
  }, [color, inGame, isMaster, member, name, originalPortraitId, portraitCharacterId]);
  const { onDrop } = useMediaDrop();
  const mediaNode = useMemo(() => {
    if (media == null) return null;
    return (
      <MessageMedia media={media} className="flex w-fit max-w-full items-start gap-1 py-2">
        <RemoveMediaButton />
      </MessageMedia>
    );
  }, [media]);

  const toolbar = useMemo(
    () => (
      <div
        className={`pt-1 transition-opacity duration-2000 ${
          hideToolbox ? 'opacity-40' : 'opacity-100'
        }`}
      >
        {isFocused ? (
          <SelfPreviewToolbar currentUser={member.user} />
        ) : (
          <SelfPreviewToolbarSpacer />
        )}
      </div>
    ),
    [hideToolbox, isFocused, member.user],
  );
  const readObserve = useReadObserve();
  const isInGameChannel = useIsInGameChannel();
  const inGameIndicator = useMemo(
    () => (inGame !== isInGameChannel ? <InGameIndicator inGame={inGame} /> : null),
    [inGame, isInGameChannel],
  );
  const boxRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (boxRef.current == null) return;
    return readObserve(boxRef.current);
  }, [readObserve]);
  useEffect(
    () => () => {
      setSelfPreviewHover(false);
    },
    [setSelfPreviewHover],
  );
  const { setNodeRef, transform, transition } = useSortable({
    id: preview.id,
    disabled: { draggable: true, droppable: isDummySelfPreview(preview) },
  });

  return (
    <DisableDelay.Provider value={isFocused}>
      <PreviewBox
        isLast={isLast}
        id={preview.id}
        inGame={inGame}
        inEditMode={editMode}
        isSelf
        onDrop={onDrop}
        pos={preview.pos}
        indent={indent}
        prevIndent={prevIndent}
        nextIndent={nextIndent}
        isInGameChannel={isInGameChannel}
        className={!editMode ? 'pt-4' : undefined}
        transform={CSS.Transform.toString(transform)}
        transition={transition}
        onMouseEnter={() => setSelfPreviewHover(true)}
        onMouseLeave={() => setSelfPreviewHover(false)}
        ref={(ref) => {
          setNodeRef(ref);
          boxRef.current = ref;
        }}
      >
        {!editMode && (
          <MessageIndentRuler
            indent={indent}
            locked={isManuallyLocked}
            onSelect={handleSelectIndent}
            onUnlock={handleUnlockIndent}
            onPreventFocusLoss={keepTextBoxFocused}
            className={clsx(
              'left-message-indent-ruler absolute -top-1.5 z-20',
              isManuallyLocked
                ? 'pointer-events-auto opacity-100'
                : [
                    'pointer-events-none opacity-0',
                    'group-hover/item:pointer-events-auto group-hover/item:opacity-100',
                    'focus-within:pointer-events-auto focus-within:opacity-100',
                    !hideToolbox &&
                      '[@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-80',
                  ],
            )}
          />
        )}
        <SelfPreviewNameCell
          isAction={isAction}
          nameNode={nameNode}
          inGameIndicator={inGameIndicator}
        />
        <div className="irc:pl-message-indent">
          <SelfPreviewContent
            myMember={member.channel}
            nameNode={nameNode}
            inGameIndicator={inGameIndicator}
            mediaNode={mediaNode}
            hidePlaceholder={hidePlaceholder}
          />
          {toolbar}
        </div>
      </PreviewBox>
    </DisableDelay.Provider>
  );
};
