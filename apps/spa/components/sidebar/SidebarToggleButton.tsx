import { useIsClient } from '@boluo/hooks/useIsClient';
import AlertTriangle from '@boluo/icons/AlertTriangle';
import PanelLeftClose from '@boluo/icons/PanelLeftClose';
import PanelLeftOpen from '@boluo/icons/PanelLeftOpen';
import Unplug from '@boluo/icons/Unplug';
import X from '@boluo/icons/X';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import { useTooltip } from '@boluo/ui/hooks/useTooltip';
import Icon from '@boluo/ui/Icon';
import { Kbd } from '@boluo/ui/Kbd';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { TooltipBox } from '@boluo/ui/TooltipBox';
import { isApple, stopPropagation } from '@boluo/utils/browser';
import { toggle } from '@boluo/utils/function';
import {
  autoUpdate,
  FloatingPortal,
  offset,
  safePolygon,
  shift,
  useDismiss,
  useFloating,
  useHover,
  useInteractions,
} from '@floating-ui/react';
import clsx from 'clsx';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { type FC, type MouseEvent, useCallback, useMemo, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useIsMobileViewport } from '../../breakpoint';
import { chatAtom, connectionStateAtom } from '../../state/chat.atoms';
import { isDesktopSidebarExpandedAtom, sidebarContentStateAtom } from '../../state/ui.atoms';
import { isMobileSidebarOpenAtom, routeAtom } from '../../state/view.atoms';

interface ConnectionStatusButtonProps {
  compact: boolean;
  spaceId: string;
  errorCode: string | null;
  onOpenConnections: () => void;
}

const ConnectionStatusButton: FC<ConnectionStatusButtonProps> = ({
  compact,
  spaceId,
  errorCode,
  onOpenConnections,
}) => {
  const intl = useIntl();
  const dispatch = useSetAtom(chatAtom);
  const [hovered, setHovered] = useState(false);
  const [dismissedErrorKey, setDismissedErrorKey] = useState<string | null>(null);

  const errorKey = errorCode != null ? `${spaceId}:${errorCode}` : null;

  const errorMessage = useMemo(() => {
    switch (errorCode) {
      case null:
        return null;
      case 'UNAUTHENTICATED':
        return intl.formatMessage({ defaultMessage: 'Please log in to continue.' });
      case 'NO_PERMISSION':
        return intl.formatMessage({ defaultMessage: 'You do not have permission to access.' });
      case 'NETWORK_ERROR':
        return intl.formatMessage({ defaultMessage: 'Network error. Please retry.' });
      case 'INVALID_TOKEN':
        return intl.formatMessage({ defaultMessage: 'Invalid token. Please retry.' });
      default:
        return intl.formatMessage({ defaultMessage: 'An unknown error occurred. Please refresh.' });
    }
  }, [errorCode, intl]);

  const showAutoError = errorKey != null && dismissedErrorKey !== errorKey;
  const floatingOpen = hovered || showAutoError;

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      setHovered(nextOpen);
      if (!nextOpen && errorKey != null) {
        setDismissedErrorKey(errorKey);
      }
    },
    [errorKey],
  );

  const { refs, floatingStyles, context } = useFloating({
    open: floatingOpen,
    onOpenChange: handleOpenChange,
    placement: 'bottom-start',
    middleware: [offset(6), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  const hover = useHover(context, {
    delay: { open: 180, close: 140 },
    handleClose: safePolygon(),
  });
  const dismiss = useDismiss(context, { bubbles: true });
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, dismiss]);

  const handleRetry = useCallback(
    (e: MouseEvent) => {
      e.stopPropagation();
      setDismissedErrorKey(null);
      dispatch({ type: 'retryConnection', payload: { mailboxId: spaceId } });
    },
    [dispatch, spaceId],
  );

  const handleDismissError = useCallback(
    (e: MouseEvent) => {
      e.stopPropagation();
      setHovered(false);
      if (errorKey != null) {
        setDismissedErrorKey(errorKey);
      }
    },
    [errorKey],
  );

  const handleClick = useCallback(
    (e: MouseEvent) => {
      e.stopPropagation();
      if (errorKey != null) {
        if (floatingOpen) {
          setHovered(false);
          setDismissedErrorKey(errorKey);
        } else {
          setDismissedErrorKey(null);
          setHovered(true);
        }
        return;
      }
      setHovered(false);
      onOpenConnections();
    },
    [errorKey, floatingOpen, onOpenConnections],
  );

  const statusLabel = errorMessage
    ? intl.formatMessage({ defaultMessage: 'Connection error' })
    : intl.formatMessage({ defaultMessage: 'Offline' });

  return (
    <div className="relative inline-flex shrink-0" ref={setReference} {...getReferenceProps()}>
      <button
        type="button"
        onClick={handleClick}
        onTouchStart={stopPropagation}
        aria-label={statusLabel}
        className={clsx(
          'relative inline-flex shrink-0 cursor-pointer items-center justify-center rounded-sm transition-colors',
          'focus:ring-border-focus focus:ring-2 focus:outline-none',
          compact
            ? 'hover:bg-pane-bg/60 h-6 w-6'
            : 'hover:bg-surface-interactive-hover h-pane-header-control w-pane-header-control',
          errorMessage ? 'text-state-danger-text' : 'text-state-warning-text',
        )}
      >
        <Icon
          icon={errorMessage ? AlertTriangle : Unplug}
          className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'}
        />
        <span
          aria-hidden
          className={clsx(
            'absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full',
            errorMessage ? 'bg-action-danger-bg' : 'bg-state-warning-text',
          )}
        />
      </button>

      {floatingOpen && (
        <FloatingPortal>
          {errorMessage ? (
            <div
              ref={setFloating}
              style={floatingStyles}
              {...getFloatingProps()}
              onClick={stopPropagation}
              className="dark bg-tooltip-bg text-tooltip-text border-border-default/20 z-overlay flex w-max max-w-xs items-center gap-2 rounded border px-3 py-2 text-left text-xs shadow-xl"
            >
              <Icon icon={AlertTriangle} className="shrink-0" />
              <span className="min-w-0 flex-1">{errorMessage}</span>
              <ButtonInline onClick={handleRetry} className="shrink-0">
                <FormattedMessage defaultMessage="Retry" />
              </ButtonInline>
              <button
                type="button"
                onClick={handleDismissError}
                aria-label={intl.formatMessage({ defaultMessage: 'Dismiss' })}
                className="text-tooltip-text-secondary hover:text-tooltip-text shrink-0 cursor-pointer rounded p-0.5"
              >
                <Icon icon={X} className="h-3 w-3" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              ref={setFloating}
              style={floatingStyles}
              {...getFloatingProps()}
              onClick={handleClick}
              className="dark bg-tooltip-bg text-tooltip-text border-border-default/20 z-overlay w-max cursor-pointer rounded border px-2.5 py-1.5 text-left text-xs shadow-xl"
            >
              <FormattedMessage defaultMessage="Offline" />
              <span className="text-tooltip-text-secondary">
                {' '}
                (<FormattedMessage defaultMessage="Click to view" />)
              </span>
            </button>
          )}
        </FloatingPortal>
      )}
    </div>
  );
};

interface Props {
  compact?: boolean;
  className?: string;
}

export const SidebarToggleButton: FC<Props> = ({ compact = false, className }) => {
  const intl = useIntl();
  const isClient = useIsClient();
  const isMobile = useIsMobileViewport();
  const [desktopExpanded, setDesktopExpanded] = useAtom(isDesktopSidebarExpandedAtom);
  const [mobileOpen, setMobileOpen] = useAtom(isMobileSidebarOpenAtom);
  const isExpanded = isMobile ? mobileOpen : desktopExpanded;
  const setExpanded = isMobile ? setMobileOpen : setDesktopExpanded;
  const [sidebarState, setSidebarState] = useAtom(sidebarContentStateAtom);
  const connectionState = useAtomValue(connectionStateAtom);
  const route = useAtomValue(routeAtom);
  const {
    showTooltip,
    setReference,
    setFloating,
    getReferenceProps,
    getFloatingProps,
    floatingStyles,
    dismiss: dismissTooltip,
  } = useTooltip('bottom-start', 6);

  const handleToggle = useCallback(
    (e: MouseEvent) => {
      e.stopPropagation();
      dismissTooltip();
      setExpanded(toggle);
    },
    [dismissTooltip, setExpanded],
  );

  const handleOpenConnections = useCallback(() => {
    if (sidebarState !== 'CONNECTIONS') {
      setSidebarState('CONNECTIONS');
    }
    setExpanded(true);
  }, [setExpanded, setSidebarState, sidebarState]);

  const statusSpaceId = isClient && !isExpanded && route.type === 'SPACE' ? route.spaceId : null;
  const showDisconnected = statusSpaceId != null && connectionState.type !== 'CONNECTED';
  const errorCode =
    statusSpaceId != null && connectionState.type === 'ERROR' ? connectionState.code : null;

  const label = isExpanded
    ? intl.formatMessage({ defaultMessage: 'Collapse Sidebar' })
    : intl.formatMessage({ defaultMessage: 'Expand Sidebar' });

  const showActive = isClient && isExpanded;

  return (
    <div className={clsx('SidebarToggleButton inline-flex shrink-0 items-center gap-1', className)}>
      <div className="relative inline-flex shrink-0" ref={setReference} {...getReferenceProps()}>
        {compact ? (
          <button
            type="button"
            onClick={handleToggle}
            onTouchStart={stopPropagation}
            aria-label={label}
            aria-pressed={isExpanded}
            className={clsx(
              'relative inline-flex h-5 w-6 shrink-0 cursor-pointer items-center justify-center rounded-sm border transition-colors',
              'focus:ring-border-focus focus:ring-2 focus:outline-none',
              showActive
                ? 'bg-pane-bg border-border-default text-text-primary hover:border-border-strong'
                : 'text-text-secondary hover:text-text-primary hover:bg-pane-bg/60 border-transparent',
            )}
          >
            <Icon icon={isExpanded ? PanelLeftClose : PanelLeftOpen} className="h-3.5 w-3.5" />
          </button>
        ) : (
          <PaneHeaderButton
            size="small"
            active={showActive}
            onClick={handleToggle}
            onTouchStart={stopPropagation}
            aria-label={label}
            className={clsx(
              'shrink-0',
              !showActive && 'text-text-secondary hover:text-text-primary',
            )}
          >
            <Icon icon={isExpanded ? PanelLeftClose : PanelLeftOpen} className="h-4 w-4" />
          </PaneHeaderButton>
        )}

        <TooltipBox
          show={showTooltip}
          ref={setFloating}
          style={floatingStyles}
          {...getFloatingProps()}
          className="TooltipBox dark bg-tooltip-bg text-tooltip-text z-overlay pointer-events-none w-max rounded-sm px-3 py-2 text-left text-xs shadow-lg"
        >
          <div className="pb-1.5">
            {isApple() ? <Kbd>⌘</Kbd> : <Kbd>Ctrl</Kbd>} + <Kbd>/</Kbd>
          </div>
          <div>{label}</div>
        </TooltipBox>
      </div>

      {showDisconnected && (
        <ConnectionStatusButton
          compact={compact}
          spaceId={statusSpaceId}
          errorCode={errorCode}
          onOpenConnections={handleOpenConnections}
        />
      )}
    </div>
  );
};
