import X from '@boluo/icons/X';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import Icon from '@boluo/ui/Icon';
import { useAtomValue, useSetAtom } from 'jotai';
import { type FC, useEffect, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { layoutNoticeAtom, paneWorkspaceAtom } from '../../state/view.atoms';

const AUTO_DISMISS_MS = 6000;

export const PaneToast: FC = () => {
  const intl = useIntl();
  const notice = useAtomValue(layoutNoticeAtom);
  const dispatch = useSetAtom(paneWorkspaceAtom);
  const [hoveredNoticeId, setHoveredNoticeId] = useState<string | null>(null);
  const [focusedNoticeId, setFocusedNoticeId] = useState<string | null>(null);
  const isPaused =
    notice != null && (hoveredNoticeId === notice.id || focusedNoticeId === notice.id);

  useEffect(() => {
    if (!notice || isPaused) return;
    const noticeId = notice.id;
    const timer = window.setTimeout(() => {
      dispatch({ type: 'DISMISS_NOTICE', noticeId });
    }, AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [dispatch, isPaused, notice]);

  if (!notice) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      onMouseEnter={() => setHoveredNoticeId(notice.id)}
      onMouseLeave={() => setHoveredNoticeId(null)}
      onFocus={() => setFocusedNoticeId(notice.id)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setFocusedNoticeId(null);
        }
      }}
      className="dark bg-tooltip-bg text-tooltip-text border-border-default/20 animate-pane-pop-in z-overlay pointer-events-auto absolute bottom-16 left-1/2 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-2 rounded-sm border px-2.5 py-1.5 text-xs shadow-lg"
    >
      <span className="min-w-0 leading-snug">
        {notice.kind === 'entered-tiled' ? (
          <FormattedMessage defaultMessage="Switched to Tiled View" />
        ) : (
          <FormattedMessage
            defaultMessage="{count, plural, one {# extra pane collapsed to a pill.} other {# extra panes collapsed to pills.}}"
            values={{ count: notice.foldedCount }}
          />
        )}
      </span>
      <ButtonInline
        variant="primary"
        onClick={() => dispatch({ type: 'UNDO_NOTICE' })}
        className="shrink-0"
      >
        <FormattedMessage defaultMessage="Undo" />
      </ButtonInline>
      <button
        type="button"
        onClick={() => dispatch({ type: 'DISMISS_NOTICE', noticeId: notice.id })}
        aria-label={intl.formatMessage({ defaultMessage: 'Dismiss' })}
        className="text-tooltip-text-secondary hover:text-tooltip-text inline-flex shrink-0 cursor-pointer items-center justify-center rounded-xs p-0.5"
      >
        <Icon icon={X} className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
