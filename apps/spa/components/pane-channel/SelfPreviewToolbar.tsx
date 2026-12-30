import clsx from 'clsx';
import { SelfPreviewFeedback } from './SelfPreviewFeedback';
import React, { type FC, type ReactNode, useMemo } from 'react';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { useAtomValue, useSetAtom, useStore } from 'jotai';
import Icon from '@boluo/ui/Icon';
import Edit from '@boluo/icons/Edit';
import PaperPlane from '@boluo/icons/PaperPlane';
import PersonRunning from '@boluo/icons/PersonRunning';
import TowerBroadcast from '@boluo/icons/TowerBroadcast';
import TriangleAlert from '@boluo/icons/TriangleAlert';
import Whisper from '@boluo/icons/Whisper';
import X from '@boluo/icons/X';
import { FormattedMessage, type IntlShape, useIntl } from 'react-intl';
import { useComposeIssues } from '../../hooks/useComposeIssues';
import { hasBlockingComposeIssue } from '../../state/compose-issues';
import { useSend } from './useSend';
import { type User } from '@boluo/api';
import { useCancelEdit } from '../../hooks/useCancelEdit';
import { useComposeAtom } from '../../hooks/useComposeAtom';
import { selectAtom } from 'jotai/utils';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { Tooltip } from '@boluo/ui/Tooltip';
import { keepTextBoxFocused } from '../compose/keepTextBoxFocused';

interface Props {
  currentUser: User;
}

interface ToolbarButtonProps {
  children: ReactNode;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  tooltip?: ReactNode;
  variant?: 'default' | 'primary';
  ref?: React.Ref<HTMLButtonElement>;
}

const ToolbarButton = ({
  children,
  onClick,
  active = false,
  disabled = false,
  ref,
  tooltip,
  variant = 'default',
}: ToolbarButtonProps) => {
  return (
    <Tooltip content={tooltip} placement="top-start" className="">
      <ButtonInline
        className="whitespace-nowrap"
        variant={variant}
        onClick={onClick}
        onMouseDown={keepTextBoxFocused}
        onTouchEnd={(e) => {
          // https://stackoverflow.com/a/71725297
          e.preventDefault();
          onClick();
        }}
        data-active={active}
        ref={ref}
        disabled={disabled}
      >
        {children}
      </ButtonInline>
    </Tooltip>
  );
};

const MuteButton: FC<{ intl: IntlShape }> = ({ intl }) => {
  const { broadcastAtom, isWhisperAtom, composeAtom } = useChannelAtoms();
  const dispatch = useSetAtom(composeAtom);
  const isWhisper = useAtomValue(isWhisperAtom);
  const isBroadcast = useAtomValue(broadcastAtom);
  const isMute = !isBroadcast || isWhisper;
  let tooltip: ReactNode = intl.formatMessage({
    defaultMessage: 'Whether broadcast your input preview.',
  });
  if (isWhisper) {
    tooltip = (
      <>
        <Icon icon={TriangleAlert} className="mr-1" />
        {intl.formatMessage({ defaultMessage: 'Will not broadcast when whispering.' })}
      </>
    );
  }
  return (
    <ToolbarButton
      active={isMute}
      tooltip={tooltip}
      onClick={() => dispatch({ type: 'toggleBroadcast', payload: {} })}
    >
      <Icon icon={TowerBroadcast} className={isMute ? 'opacity-50' : ''} />
      <FormattedMessage defaultMessage="Mute" />
    </ToolbarButton>
  );
};

const ActionButton: FC<{ intl: IntlShape }> = ({ intl }) => {
  const { isActionAtom, composeAtom } = useChannelAtoms();
  const dispatch = useSetAtom(composeAtom);
  const isAction = useAtomValue(isActionAtom);
  const tooltip = intl.formatMessage({ defaultMessage: 'Mark as an action.' });
  return (
    <ToolbarButton
      active={isAction}
      tooltip={tooltip}
      onClick={() => dispatch({ type: 'toggleAction', payload: {} })}
    >
      <Icon icon={PersonRunning} className={isAction ? '' : 'opacity-50'} />
      <FormattedMessage defaultMessage="Action" />
    </ToolbarButton>
  );
};

const SendButton: FC<{ intl: IntlShape }> = () => {
  const composeAtom = useComposeAtom();
  const cancelEdit = useCancelEdit();
  const editAtom = useMemo(() => selectAtom(composeAtom, ({ edit }) => edit), [composeAtom]);
  const editMode = useAtomValue(editAtom) != null;
  const issues = useComposeIssues();
  const send = useSend();
  return (
    <>
      <ToolbarButton
        disabled={hasBlockingComposeIssue(issues)}
        variant="primary"
        onClick={() => void send()}
      >
        <Icon icon={editMode ? Edit : PaperPlane} />
        {editMode ? (
          <FormattedMessage defaultMessage="Edit" />
        ) : (
          <FormattedMessage defaultMessage="Send" />
        )}
      </ToolbarButton>
      {editMode && (
        <ToolbarButton onClick={cancelEdit}>
          <Icon icon={X} />
        </ToolbarButton>
      )}
    </>
  );
};

const WhisperButton: FC<{ currentUser: User; intl: IntlShape }> = ({ currentUser, intl }) => {
  const { isWhisperAtom, composeAtom, lastWhisperRecipientsAtom } = useChannelAtoms();
  const dispatch = useSetAtom(composeAtom);
  const isWhisper = useAtomValue(isWhisperAtom);
  const store = useStore();
  const onClick = () => {
    const { usernames, excludesMaster } = store.get(lastWhisperRecipientsAtom);

    dispatch({
      type: 'toggleWhisper',
      payload: {
        usernames: usernames.length === 0 ? [currentUser.username] : usernames,
        excludesMaster,
      },
    });
  };
  return (
    <ToolbarButton
      active={isWhisper}
      tooltip={intl.formatMessage({ defaultMessage: 'Only visible to selected people.' })}
      onClick={onClick}
    >
      <Icon icon={Whisper} className={isWhisper ? '' : 'opacity-50'} />
      <FormattedMessage defaultMessage="Whisper" />
    </ToolbarButton>
  );
};

const toolbarClassName =
  'pr-message-compact irc:pr-message font-ui relative flex w-full flex-wrap justify-start gap-1 text-sm';

/** Keeps the height of a one-row toolbar while there is none. */
export const SelfPreviewToolbarSpacer: FC = () => (
  <div aria-hidden="true" className={clsx('invisible', toolbarClassName)}>
    <ButtonInline tabIndex={-1}>{'\u200b'}</ButtonInline>
  </div>
);

export const SelfPreviewToolbar: FC<Props> = ({ currentUser }) => {
  const intl = useIntl();
  const whisperButton = useMemo(
    () => <WhisperButton intl={intl} currentUser={currentUser} />,
    [currentUser, intl],
  );
  const muteButton = useMemo(() => <MuteButton intl={intl} />, [intl]);
  const actionButton = useMemo(() => <ActionButton intl={intl} />, [intl]);
  const sendButton = useMemo(() => <SendButton intl={intl} />, [intl]);
  return (
    <div className={clsx('SelfPreviewToolbar', toolbarClassName)}>
      {actionButton}
      {whisperButton}
      {muteButton}
      <div className="ml-auto flex gap-1">
        <SelfPreviewFeedback />
        {sendButton}
      </div>
    </div>
  );
};
