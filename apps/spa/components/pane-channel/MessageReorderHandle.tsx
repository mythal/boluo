import type { useSortable } from '@dnd-kit/sortable';
import clsx from 'clsx';
import Move from '@boluo/icons/Move';
import MoveVertical from '@boluo/icons/MoveVertical';
import { type FC, useMemo, type ReactNode } from 'react';
import { useIntl } from 'react-intl';
import { Spinner } from '@boluo/ui/Spinner';
import { MessageHandleBox } from '@boluo/ui/chat/MessageHandleBox';
import { Delay } from '@boluo/ui/Delay';
import { type FailTo } from '../../state/channel.types';
import { useIsOptimistic } from '../../hooks/useIsOptimistic';
import { ChatItemMessageFail } from './ChatItemMessageFail';

type UseSortableReturn = ReturnType<typeof useSortable>;

interface Props {
  draggable: boolean;
  lifting?: boolean;
  listeners?: UseSortableReturn['listeners'];
  attributes?: UseSortableReturn['attributes'];
  children?: React.ReactNode;
  failTo: FailTo | null | undefined;
  ref?: React.Ref<HTMLDivElement>;
}

export const MessageReorderHandle: FC<Props> = ({
  lifting = false,
  listeners,
  attributes,
  draggable,
  failTo,
  ref,
}) => {
  const intl = useIntl();
  const loading = useIsOptimistic();
  if (loading || !draggable) {
    listeners = undefined;
    attributes = undefined;
  }
  const icon: ReactNode = useMemo(() => {
    if (failTo) {
      return <ChatItemMessageFail failTo={failTo} />;
    } else if (loading) {
      return <Spinner className="inline text-xs" />;
    } else if (lifting) {
      return <Move className="inline text-xs" />;
    } else if (draggable) {
      return (
        <>
          <MoveVertical className="inline text-xs group-hover/handle:hidden" />
          <Move className="hidden text-xs group-hover/handle:inline" />
        </>
      );
    }
  }, [failTo, loading, lifting, draggable]);
  const canBeDragged = !lifting && draggable && !loading && failTo == null;
  const label = canBeDragged
    ? intl.formatMessage({ defaultMessage: 'Drag to reorder or indent' })
    : undefined;
  return (
    <MessageHandleBox>
      <div
        ref={ref}
        {...listeners}
        {...attributes}
        aria-label={label}
        title={label}
        className={clsx(
          'group/handle text-text-muted rounded-sm pl-2 text-right',
          lifting && 'text-text-primary cursor-grabbing',
          canBeDragged && 'hover:text-text-secondary cursor-grab',
          failTo != null && 'cursor-not-allowed',
          loading && 'cursor-wait',
        )}
      >
        <Delay fallback={null}>
          <div>{icon}</div>
        </Delay>
      </div>
    </MessageHandleBox>
  );
};
