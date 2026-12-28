import { type ReactNode, useMemo } from 'react';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { selectAtom } from 'jotai/utils';
import { atom, useAtomValue, useSetAtom } from 'jotai';
import { chatAtom } from '../../state/chat.atoms';
import { useChannelId } from '../../hooks/useChannelId';
import { useShelveOrphanedEdit } from '../../hooks/useShelveOrphanedEdit';
import { type Message, type User } from '@boluo/api';
import { FormattedMessage, useIntl } from 'react-intl';
import { Content } from '../pane-channel/Content';
import { messageToParsed } from '@boluo/interpreter';
import { Name } from '../pane-channel/Name';
import AlertTriangle from '@boluo/icons/AlertTriangle';
import Edit from '@boluo/icons/Edit';
import X from '@boluo/icons/X';
import Icon from '@boluo/ui/Icon';
import { ButtonInline } from '@boluo/ui/ButtonInline';

interface Props {
  currentUser: User;
}

export const EditMessageBanner = ({ currentUser }: Props) => {
  const channelId = useChannelId();
  const { composeAtom } = useChannelAtoms();
  const dispatch = useSetAtom(composeAtom);
  const shelveOrphanedEdit = useShelveOrphanedEdit();
  const editingInfoAtom = useMemo(
    () => selectAtom(composeAtom, (compose) => (compose.edit ? compose.previewId : null)),
    [composeAtom],
  );
  const targetMessageAtom = useMemo(
    () =>
      atom((get): Message | null => {
        const targetMessageId = get(editingInfoAtom);
        const chat = get(chatAtom);
        const channel = chat.channels[channelId];
        if (!targetMessageId || !channel) return null;
        return channel.messages.get(targetMessageId) ?? null;
      }),
    [channelId, editingInfoAtom],
  );
  const message = useAtomValue(targetMessageAtom);
  const intl = useIntl();
  const cancelEditTitle = intl.formatMessage({ defaultMessage: 'Cancel edit' });
  const handleCanelEdit = () => {
    dispatch({ type: 'reset', payload: {} });
  };

  const nameNode = useMemo(() => {
    if (!message) return null;
    return (
      <Name
        inGame={message.inGame ?? false}
        name={message.name}
        isMaster={message.isMaster ?? false}
        self={currentUser.id === message.senderId}
        userId={message.senderId}
        characterId={message.characterId}
        portraitId={message.portraitId}
      />
    );
  }, [message, currentUser]);
  const parsed = useMemo(() => {
    if (!message) return null;
    return messageToParsed(message.text, message.entities);
  }, [message]);
  let content: ReactNode;
  if (!message || !parsed) {
    content = (
      <div className="flex items-center gap-2 text-sm">
        <div className="text-text-secondary grow" role="status">
          <Icon className="mr-1" icon={AlertTriangle} />
          <FormattedMessage defaultMessage="The message you are editing can't be found. It may have been deleted." />
        </div>
        <ButtonInline className="shrink-0" onClick={shelveOrphanedEdit}>
          <FormattedMessage defaultMessage="Save as Draft" />
        </ButtonInline>
      </div>
    );
  } else {
    content = (
      <div className="relative flex items-center gap-2">
        <div className="text-text-secondary w-18 flex-none text-sm">
          <Icon className="mr-1" icon={Edit} />
          <span>
            <FormattedMessage defaultMessage="Editing" />
          </span>
        </div>
        <div className="grow">
          <div className="text-text-secondary text-xs"></div>
          <div className="text-text-secondary max-h-6 overflow-hidden text-sm">
            <Content
              source={message.text}
              entities={parsed.entities}
              isAction={message.isAction ?? false}
              isArchived={false}
              nameNode={nameNode}
            />
          </div>
        </div>
        <div className="text-sm">
          <ButtonInline aria-label={cancelEditTitle} onClick={handleCanelEdit}>
            <Icon icon={X} />
          </ButtonInline>
        </div>
      </div>
    );
  }
  return <div className="EditMessageBanner pb-1 pl-1">{content}</div>;
};
