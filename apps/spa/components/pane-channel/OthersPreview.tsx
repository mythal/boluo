import clsx from 'clsx';
import { type FC, useDeferredValue, useMemo, useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useIntl } from 'react-intl';
import Edit from '@boluo/icons/Edit';
import View from '@boluo/icons/View';
import { emptyParseResult, messageToParsed, type ParseResult } from '@boluo/interpreter';
import { type PreviewItem } from '../../state/channel.types';
import { Content } from './Content';
import { Name } from './Name';
import { OthersPreviewNoBroadcast } from './OthersPreviewNoBroadcast';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { DraftLabel } from '@boluo/ui/chat/DraftLabel';
import { InGameIndicator, NameWithInGameIndicator } from '@boluo/ui/chat/InGameIndicator';
import { NameColon } from '@boluo/ui/chat/NameColon';
import { PreviewBox } from '@boluo/ui/chat/PreviewBox';
import { Tooltip } from '@boluo/ui/Tooltip';
import { useIsInGameChannel } from '../../hooks/useIsInGameChannel';

interface Props {
  preview: PreviewItem;
  isLast: boolean;
}

const ShowOriginalButton: FC<{ showOriginal: boolean; onToggle: () => void }> = ({
  showOriginal,
  onToggle,
}) => {
  const intl = useIntl();
  const label = intl.formatMessage({ defaultMessage: 'Editing; Show original' });
  return (
    <Tooltip content={label} placement="top-start" className="">
      <ButtonInline aria-pressed={showOriginal} aria-label={label} onClick={onToggle}>
        <span className="p-0.5">{showOriginal ? <View /> : <Edit />}</span>
      </ButtonInline>
    </Tooltip>
  );
};

export const OthersPreview: FC<Props> = ({ preview, isLast }) => {
  const { isMaster, isAction, name } = preview;
  const [showOriginal, setShowOriginal] = useState(false);
  const original = showOriginal ? preview.original : undefined;
  const displayInGame = (original != null ? original.inGame : preview.inGame) ?? false;
  const displayIsMaster =
    (preview.original != null ? preview.original.isMaster : isMaster) ?? false;

  const parsed: ParseResult = useMemo(() => {
    if (original != null) {
      return messageToParsed(original.text, original.entities);
    }
    const text = preview.text || '';
    const entities = preview.entities;
    return { ...emptyParseResult, text, entities };
  }, [original, preview.text, preview.entities]);

  const nameNode = useMemo(() => {
    return (
      <Name
        inGame={displayInGame}
        name={original != null ? original.name : name}
        isMaster={displayIsMaster}
        userId={preview.senderId}
        messageColor={preview.original?.color}
        colorSeed={preview.original?.characterId}
        characterId={preview.original?.characterId}
        portraitId={preview.original?.portraitId}
        isPreview
        self
      />
    );
  }, [
    original,
    displayInGame,
    displayIsMaster,
    name,
    preview.original?.characterId,
    preview.original?.portraitId,
    preview.original?.color,
    preview.senderId,
  ]);

  const { text: source, entities } = useDeferredValue(parsed);
  const isInGameChannel = useIsInGameChannel();
  const { setNodeRef, transform, transition } = useSortable({
    id: preview.id,
    disabled: { draggable: true, droppable: false },
  });
  const isDraft = original == null;
  const displayIsAction = (original != null ? original.isAction : isAction) ?? false;
  const inGameIndicator = useMemo(
    () => (displayInGame !== isInGameChannel ? <InGameIndicator inGame={displayInGame} /> : null),
    [displayInGame, isInGameChannel],
  );

  const handle =
    preview.original != null ? (
      <ShowOriginalButton
        showOriginal={showOriginal}
        onToggle={() => setShowOriginal((show) => !show)}
      />
    ) : undefined;

  return (
    <PreviewBox
      ref={setNodeRef}
      transform={CSS.Transform.toString(transform)}
      transition={transition}
      id={preview.id}
      inEditMode={preview.edit != null}
      isSelf={false}
      inGame={displayInGame}
      isInGameChannel={isInGameChannel}
      isMaster={displayIsMaster}
      isLast={isLast}
      pos={preview.pos}
      isDraft={isDraft}
      handle={handle}
      className="text-text-secondary"
    >
      {isDraft && <DraftLabel isEditing={preview.edit != null} />}
      <div className={clsx('irc:text-right', isDraft && !displayIsAction && 'pr-message irc:pr-0')}>
        {displayIsAction ? null : (
          <NameWithInGameIndicator inGameIndicator={inGameIndicator}>
            {nameNode}
            <NameColon isMaster={displayIsMaster} />
          </NameWithInGameIndicator>
        )}
      </div>
      <div
        className={isDraft && displayIsAction ? 'pr-message' : 'pr-message-compact irc:pr-message'}
      >
        {original == null && preview.text == null ? (
          <OthersPreviewNoBroadcast timestamp={preview.timestamp} />
        ) : (
          <Content
            source={source}
            entities={entities}
            isAction={displayIsAction}
            isArchived={false}
            isPreview={original == null}
            nameNode={nameNode}
            inGameIndicator={inGameIndicator}
            seed={original?.seed}
          />
        )}
      </div>
    </PreviewBox>
  );
};
