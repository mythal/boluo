import { ButtonInline } from '@boluo/ui/ButtonInline';
import { type FC, useEffect } from 'react';
import BookCopy from '@boluo/icons/BookCopy';
import { FormattedMessage } from 'react-intl';
import { dateFormat, dateTimeFormat, timeFormat } from '../../date';
import type { ComposeDraftEntry } from '../../state/compose-backup.worker.types';
import { Popover } from '@boluo/ui/Popover';
import { usePopover } from '@boluo/ui/hooks/usePopover';
import Icon from '@boluo/ui/Icon';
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

  const popover = usePopover({ open, onOpenChange: setOpen, placement: 'top-end' });

  useEffect(() => {
    if (drafts.length === 0 && open) {
      setOpen(false);
    }
  }, [drafts.length, open, setOpen]);

  if (drafts.length === 0) {
    return null;
  }

  return (
    <span className={isFocused ? 'opacity-100' : 'opacity-0'}>
      <ButtonInline {...popover.triggerProps}>
        <Icon icon={BookCopy} />
        <FormattedMessage
          defaultMessage="Draft History ({count})"
          values={{ count: drafts.length }}
        />
      </ButtonInline>
      <Popover
        popover={popover}
        className="max-h-[min(24rem,var(--popover-available-height))] max-w-sm overflow-y-auto p-2"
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
      </Popover>
    </span>
  );
};
