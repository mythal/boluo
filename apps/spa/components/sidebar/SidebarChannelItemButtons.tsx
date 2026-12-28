import type { Channel } from '@boluo/api';
import ArrowLeft from '@boluo/icons/ArrowLeft';
import ArrowRight from '@boluo/icons/ArrowRight';
import PanelRight from '@boluo/icons/PanelRight';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import Icon from '@boluo/ui/Icon';
import { Tooltip } from '@boluo/ui/Tooltip';
import clsx from 'clsx';
import { atom, useAtomValue, useSetAtom } from 'jotai';
import { useMemo } from 'react';
import { useIntl } from 'react-intl';
import { useIsMobileViewport } from '../../breakpoint';
import { useRequestComposeFocus } from '../../hooks/useComposeFocusRequest';
import { useOpenPane } from '../../hooks/useOpenPane';
import { isSamePane } from '../../state/panes';
import { dockedLayoutAtom, isTiledModeAtom, paneWorkspaceAtom } from '../../state/view.atoms';

interface Props {
  channel: Channel;
}

export const SidebarChannelItemButtons = ({ channel }: Props) => {
  const channelId = channel.id;
  const isMobile = useIsMobileViewport();
  const isTiled = useAtomValue(isTiledModeAtom);
  const openPane = useOpenPane();
  const requestComposeFocus = useRequestComposeFocus();
  const dispatch = useSetAtom(paneWorkspaceAtom);
  const intl = useIntl();

  const isOpenInSub = useAtomValue(
    useMemo(
      () =>
        atom((get) => {
          const layout = get(dockedLayoutAtom);
          return (
            layout.mode === 'main-sub' &&
            layout.sub != null &&
            isSamePane(layout.sub.current.data, { type: 'CHANNEL', channelId })
          );
        }),
      [channelId],
    ),
  );

  if (isMobile || isTiled) {
    return null;
  }

  const label = isOpenInSub
    ? intl.formatMessage({ defaultMessage: 'Close Secondary Pane' })
    : intl.formatMessage({ defaultMessage: 'Open in Secondary Pane' });

  const handleClick = (e: React.MouseEvent) => {
    if (isOpenInSub) {
      dispatch({ type: 'CLOSE_SUB' });
    } else {
      requestComposeFocus(channelId, e);
      openPane({ type: 'CHANNEL', channelId }, 'sub');
    }
  };

  return (
    <div className="SidebarChannelItemButtons absolute top-1 right-1 flex items-center">
      {isOpenInSub && (
        <span
          aria-hidden
          className="text-text-muted inline-flex h-6 items-center px-1.5 group-focus-within:hidden group-hover:hidden"
        >
          <Icon icon={PanelRight} className="h-3.5 w-3.5" />
        </span>
      )}
      <div
        className={clsx(
          isOpenInSub
            ? 'hidden group-focus-within:flex group-hover:flex'
            : 'opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100',
        )}
      >
        <Tooltip content={label} placement="right">
          <ButtonInline
            className="h-6"
            aria-pressed={isOpenInSub}
            onClick={handleClick}
            aria-label={
              isOpenInSub
                ? label
                : intl.formatMessage(
                    { defaultMessage: 'Open {channel} in Secondary Pane' },
                    { channel: channel.name },
                  )
            }
          >
            <Icon icon={isOpenInSub ? ArrowLeft : ArrowRight} className="h-3 w-3 shrink-0" />
            <Icon icon={PanelRight} className="h-3.5 w-3.5 shrink-0" />
          </ButtonInline>
        </Tooltip>
      </div>
    </div>
  );
};
