import SplitHorizontal from '@boluo/icons/SplitHorizontal';
import {
  type FC,
  type MouseEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { usePaneActions } from '../../hooks/usePaneActions';
import { useChannelId } from '../../hooks/useChannelId';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { useTooltip } from '@boluo/ui/hooks/useTooltip';
import { TooltipBox } from '@boluo/ui/TooltipBox';
import { CircleIndicator } from '@boluo/ui/CircleIndicator';
import { useLongPressProgress } from '../../hooks/useLongPressProgress';
import { usePaneBelowHasTarget } from '../../hooks/usePaneBelowHasTarget';

const LONG_PRESS_DURATION = 1000;
const SHORT_PRESS_THRESHOLD = 100;
const BELOW_PANE_RATIO = '1/2';

export const ChannelHeaderSplitPaneButton: FC = () => {
  const intl = useIntl();
  const { duplicatePane, openPane } = usePaneActions();
  const channelId = useChannelId();
  const longPressTimeoutRef = useRef<number | null>(null);
  const longPressVisualTimeoutRef = useRef<number | null>(null);
  const [longPressStart, setLongPressStart] = useState<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const {
    showTooltip,
    setReference,
    setFloating,
    getFloatingProps,
    getReferenceProps,
    floatingStyles,
  } = useTooltip('bottom');
  const hasSameBelowPane = usePaneBelowHasTarget({ type: 'CHANNEL', channelId });
  const longPressDisabled = hasSameBelowPane;
  const showProgress = longPressStart != null;
  const { progress, resetProgress } = useLongPressProgress(
    longPressStart,
    LONG_PRESS_DURATION,
    showProgress,
  );

  const createBelowPane = useCallback(() => {
    openPane(
      { type: 'CHANNEL', channelId },
      { type: 'SHOW_BELOW', ratio: BELOW_PANE_RATIO },
    );
  }, [channelId, openPane]);

  const clearLongPressTimeout = useCallback(() => {
    if (longPressTimeoutRef.current != null) {
      clearTimeout(longPressTimeoutRef.current);
      longPressTimeoutRef.current = null;
    }
  }, []);
  const clearLongPressVisualTimeout = useCallback(() => {
    if (longPressVisualTimeoutRef.current != null) {
      clearTimeout(longPressVisualTimeoutRef.current);
      longPressVisualTimeoutRef.current = null;
    }
  }, []);

  const resetLongPressState = useCallback(
    (keepTrigger = false) => {
      clearLongPressTimeout();
      clearLongPressVisualTimeout();
      resetProgress();
      // Effects call this to cancel an in-flight press; the timer cleanup
      // above can't move into render.
      // eslint-disable-next-line @eslint-react/set-state-in-effect
      setLongPressStart(null);
      if (!keepTrigger) {
        longPressTriggeredRef.current = false;
      }
    },
    [clearLongPressTimeout, clearLongPressVisualTimeout, resetProgress],
  );

  const handleLongPress = useCallback(() => {
    clearLongPressTimeout();
    clearLongPressVisualTimeout();
    if (longPressDisabled) return;
    longPressTriggeredRef.current = true;
    resetProgress();
    setLongPressStart(null);
    createBelowPane();
  }, [
    clearLongPressTimeout,
    clearLongPressVisualTimeout,
    createBelowPane,
    longPressDisabled,
    resetProgress,
  ]);

  const handlePointerDown = useCallback(
    (event: PointerEvent<HTMLButtonElement>) => {
      if (longPressDisabled) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
      resetLongPressState();
      longPressTriggeredRef.current = false;
      longPressVisualTimeoutRef.current = window.setTimeout(
        () => setLongPressStart(start),
        SHORT_PRESS_THRESHOLD,
      );
      longPressTimeoutRef.current = window.setTimeout(handleLongPress, LONG_PRESS_DURATION);
    },
    [handleLongPress, longPressDisabled, resetLongPressState],
  );

  const handlePointerUp = useCallback(() => {
    resetLongPressState(longPressTriggeredRef.current);
  }, [resetLongPressState]);
  const handlePointerLeave = useCallback(() => {
    resetLongPressState(longPressTriggeredRef.current);
  }, [resetLongPressState]);
  const handlePointerCancel = useCallback(() => {
    resetLongPressState(longPressTriggeredRef.current);
  }, [resetLongPressState]);

  useEffect(
    () => () => {
      resetLongPressState();
    },
    [resetLongPressState],
  );

  useEffect(() => {
    if (longPressDisabled) {
      resetLongPressState();
    }
  }, [longPressDisabled, resetLongPressState]);

  const handleClick = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      if (longPressTriggeredRef.current) {
        event.preventDefault();
        event.stopPropagation();
      }
      const shouldSkip = longPressTriggeredRef.current;
      longPressTriggeredRef.current = false;
      if (shouldSkip) return;
      duplicatePane();
    },
    [duplicatePane],
  );

  return (
    <div
      className="ChannelHeaderSplitPaneButton inline-flex"
      ref={setReference}
      {...getReferenceProps()}
    >
      <PaneHeaderButton
        onClick={handleClick}
        aria-label={intl.formatMessage({ defaultMessage: 'Split pane' })}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onPointerCancel={handlePointerCancel}
      >
        {showProgress ? (
          <CircleIndicator className="h-4 w-4" progress={progress} />
        ) : (
          <SplitHorizontal className="h-4 w-4" />
        )}
        <span className="sr-only">
          <FormattedMessage defaultMessage="Split" />
        </span>
      </PaneHeaderButton>
      <TooltipBox
        show={showTooltip}
        style={floatingStyles}
        ref={setFloating}
        {...getFloatingProps()}
        defaultStyle
      >
        <div className="text-sm">
          <FormattedMessage defaultMessage="Split" />
        </div>
        {!longPressDisabled && (
          <div className="text-tooltip-text-secondary text-sm">
            <FormattedMessage defaultMessage="Long press to vertical split" />
          </div>
        )}
      </TooltipBox>
    </div>
  );
};
