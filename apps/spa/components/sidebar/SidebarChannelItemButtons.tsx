import CornerDownRight from '@boluo/icons/CornerDownRight';
import Plus from '@boluo/icons/Plus';
import X from '@boluo/icons/X';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { useColumnLimit } from '../../hooks/useColumnLimit';
import { useAtomValue } from 'jotai';
import { paneColumnCountAtom } from '../../state/view.atoms';
import { usePaneActions } from '../../hooks/usePaneActions';
import { useIntl } from 'react-intl';
import { useMemo } from 'react';
import { selectAtom } from 'jotai/utils';

interface Props {
  active: boolean;
  channelId: string;
}

export const SidebarChannelItemButtons = ({ active, channelId }: Props) => {
  const columnLimit = useColumnLimit();
  const { closePaneByTarget, focusNextPaneByTarget, openPane } = usePaneActions();
  const intl = useIntl();
  const labelClose = intl.formatMessage({ defaultMessage: 'Close Pane' });
  const labelFocus = intl.formatMessage({ defaultMessage: 'Focus Next' });
  const labelOpenNew = intl.formatMessage({ defaultMessage: 'Open New Pane' });
  const threeOrMoreColumns = useAtomValue(
    useMemo(() => selectAtom(paneColumnCountAtom, (count) => count >= 3), []),
  );

  const handleClose = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (active) {
      closePaneByTarget({ type: 'CHANNEL', channelId });
    }
  };
  const handleNew = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    openPane({ type: 'CHANNEL', channelId }, { type: 'NEW_COLUMN' });
  };
  const handleFocus = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();

    focusNextPaneByTarget({ type: 'CHANNEL', channelId });
  };
  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="SidebarChannelItemButtons flex gap-1 px-1 py-1"
    >
      {active && threeOrMoreColumns && (
        <ButtonInline
          className="h-5 w-5"
          onClick={handleFocus}
          aria-label={labelFocus}
          title={labelFocus}
        >
          <CornerDownRight />
        </ButtonInline>
      )}

      {active && (
        <ButtonInline
          className="h-5 w-5"
          onClick={handleClose}
          aria-label={labelClose}
          title={labelClose}
        >
          <X />
        </ButtonInline>
      )}

      {columnLimit > 1 && (
        <ButtonInline className="h-5 w-5" onClick={handleNew} aria-label={labelOpenNew}>
          <Plus />
        </ButtonInline>
      )}
    </div>
  );
};
