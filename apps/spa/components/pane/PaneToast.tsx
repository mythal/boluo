import { ButtonInline } from '@boluo/ui/ButtonInline';
import { Toast } from '@boluo/ui/Toast';
import { useAtomValue, useSetAtom } from 'jotai';
import { type FC, useEffect, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { layoutNoticeAtom, paneWorkspaceAtom } from '../../state/view.atoms';

const AUTO_DISMISS_MS = 6000;

export const PaneToast: FC = () => {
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
    <Toast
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
      className="z-overlay pointer-events-auto absolute bottom-16 left-1/2 max-w-[calc(100%-1.5rem)] -translate-x-1/2"
      action={
        <ButtonInline
          variant="primary"
          onClick={() => dispatch({ type: 'UNDO_NOTICE' })}
          className="shrink-0"
        >
          <FormattedMessage defaultMessage="Undo" />
        </ButtonInline>
      }
      onDismiss={() => dispatch({ type: 'DISMISS_NOTICE', noticeId: notice.id })}
    >
      <span className="min-w-0">
        {notice.kind === 'entered-tiled' ? (
          <FormattedMessage defaultMessage="Switched to Tiled View" />
        ) : (
          <FormattedMessage
            defaultMessage="{count, plural, one {# extra pane collapsed to a pill.} other {# extra panes collapsed to pills.}}"
            values={{ count: notice.foldedCount }}
          />
        )}
      </span>
    </Toast>
  );
};
