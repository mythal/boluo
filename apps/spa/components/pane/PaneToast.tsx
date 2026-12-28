import { ButtonInline } from '@boluo/ui/ButtonInline';
import { Toast } from '@boluo/ui/Toast';
import { useAtomValue, useSetAtom } from 'jotai';
import { type FC, useCallback } from 'react';
import { FormattedMessage } from 'react-intl';
import { useToastAutoDismiss } from '../../hooks/useToastAutoDismiss';
import { layoutNoticeAtom, paneWorkspaceAtom } from '../../state/view.atoms';

export const PaneToast: FC = () => {
  const notice = useAtomValue(layoutNoticeAtom);
  const dispatch = useSetAtom(paneWorkspaceAtom);
  const dismiss = useCallback(
    (noticeId: string) => dispatch({ type: 'DISMISS_NOTICE', noticeId }),
    [dispatch],
  );
  const pauseHandlers = useToastAutoDismiss(notice?.id ?? null, dismiss);

  if (!notice) return null;

  return (
    <Toast
      role="status"
      aria-live="polite"
      {...pauseHandlers}
      className="z-overlay pointer-events-auto absolute top-[calc(var(--spacing-pane-header)+2.5rem)] left-1/2 max-w-[calc(100%-1.5rem)] -translate-x-1/2"
      action={
        <ButtonInline
          variant="primary"
          onClick={() => dispatch({ type: 'UNDO_NOTICE' })}
          className="shrink-0"
        >
          <FormattedMessage defaultMessage="Undo" />
        </ButtonInline>
      }
      onDismiss={() => dismiss(notice.id)}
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
