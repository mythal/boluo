import * as React from 'react';
import {
  Draggable,
  type DraggableProvided,
  type DraggableProvidedDragHandleProps,
} from '@hello-pangea/dnd';
import { type ChannelMember } from '../../api/channels';
import { type MessageItem, type PreviewItem } from '../../states/chat-item-set';
import MyPreview from './compose/MyPreview';
import ChatMessageItem from './MessageItem';
import ChatPreviewItem from './PreviewItem';

interface Props {
  item: PreviewItem | MessageItem;
  myMember?: ChannelMember | undefined;
  sameSender?: boolean;
  index: number;
  editItem: PreviewItem | undefined;
}

const itemSwitch = (
  item: PreviewItem | MessageItem,
  editItem: PreviewItem | undefined,
  sameSender: boolean,
  myMember?: ChannelMember,
  handleProps?: DraggableProvidedDragHandleProps | null,
) => {
  const myId = myMember?.userId;
  if (item.type === 'MESSAGE') {
    const { message } = item;
    if (editItem !== undefined) {
      if (myId && editItem.preview.senderId === myId) {
        return <MyPreview key={item.id} preview={editItem.preview} />;
      }
      return <ChatPreviewItem preview={editItem.preview} />;
    }
    return (
      <ChatMessageItem
        message={message}
        mine={item.mine}
        myMember={myMember}
        handleProps={handleProps}
        sameSender={sameSender}
      />
    );
  } else if (myMember && item.preview.senderId === myMember.userId) {
    return <MyPreview key={item.id} preview={item.preview} />;
  } else {
    return <ChatPreviewItem key={item.id} preview={item.preview} />;
  }
};
function ChatItem({ item, myMember, index, sameSender = false, editItem }: Props) {
  const draggable =
    myMember && item?.type === 'MESSAGE' && (item.mine || myMember.isMaster) && !editItem;
  const id = item?.id || myMember?.userId || 'UNEXPECTED';
  const renderer = (provided: DraggableProvided) => {
    return (
      <div>
        <div ref={provided.innerRef} {...provided.draggableProps}>
          {itemSwitch(item, editItem, sameSender, myMember, provided.dragHandleProps)}
        </div>
      </div>
    );
  };
  return (
    <Draggable draggableId={id} index={index} isDragDisabled={!draggable}>
      {renderer}
    </Draggable>
  );
}

export default React.memo(ChatItem);
