import { ButtonInline } from '@boluo/ui/ButtonInline';
import {
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  shift,
  useDismiss,
  useFloating,
  useInteractions,
} from '@floating-ui/react';
import { type FC, useEffect } from 'react';
import BookCopy from '@boluo/icons/BookCopy';
import { FormattedMessage } from 'react-intl';
import { dateFormat, dateTimeFormat, timeFormat } from '../../date';
import type { ComposeDraftEntry } from '../../state/compose-backup.worker.types';
import { FloatingBox } from '@boluo/ui/FloatingBox';
import Icon from '@boluo/ui/Icon';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { useAtom } from 'jotai';
import { usePaneIsFocus } from '../../hooks/usePaneIsFocus';

const draftTime = (date: Date): string =>
  dateFormat(date) === dateFormat(new Date()) ? timeFormat(date) : dateTimeFormat(date);

interface DraftHistoryButtonProps {
  drafts: ComposeDraftEntry[];
  onRestore: (text: string) => void;
}

export const DraftHistoryButton: FC<DraftHistoryButtonProps> = ({ drafts, onRestore }) => {
  const { selfPreviewDraftHistoryOpenAtom } = useChannelAtoms();
  const isFocused = usePaneIsFocus();
  const [open, setOpen] = useAtom(selfPreviewDraftHistoryOpenAtom);

  const { refs, floatingStyles, context } = useFloating<HTMLSpanElement>({
    open,
    onOpenChange: setOpen,
    placement: 'top-end',
    middleware: [offset(8), flip({ fallbackAxisSideDirection: 'start' }), shift()],
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  const dismiss = useDismiss(context);
  const { getFloatingProps } = useInteractions([dismiss]);

  useEffect(() => {
    if (drafts.length === 0 && open) {
      setOpen(false);
    }
  }, [drafts.length, open, setOpen]);

  if (drafts.length === 0) {
    return null;
  }

  return (
    <span ref={setReference} className={isFocused ? 'opacity-100' : 'opacity-0'}>
      <ButtonInline aria-pressed={open} onClick={() => setOpen((value) => !value)}>
        <Icon icon={BookCopy} className="mr-1" />
        <FormattedMessage
          defaultMessage="Draft History ({count})"
          values={{ count: drafts.length }}
        />
      </ButtonInline>
      {open && (
        <FloatingPortal>
          <FloatingBox
            className="max-h-96 max-w-sm overflow-y-auto p-2"
            ref={setFloating}
            style={floatingStyles}
            {...getFloatingProps()}
          >
            <div className="flex flex-col">
              {drafts.map((draft) => (
                <button
                  key={draft.id}
                  type="button"
                  onClick={() => {
                    onRestore(draft.text);
                    setOpen(false);
                  }}
                  className="hover:bg-surface-interactive-hover flex cursor-pointer items-baseline gap-3 rounded px-2 py-1.5 text-left"
                >
                  <span className="line-clamp-3 min-w-0 flex-1 text-sm wrap-anywhere">
                    {draft.text}
                  </span>
                  <span className="text-text-secondary shrink-0 text-xs tabular-nums">
                    {draftTime(new Date(draft.updatedAt))}
                  </span>
                </button>
              ))}
            </div>
          </FloatingBox>
        </FloatingPortal>
      )}
    </span>
  );
};
