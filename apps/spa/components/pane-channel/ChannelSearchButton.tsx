import Search from '@boluo/icons/Search';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { useAtom } from 'jotai';
import { type FC, useCallback } from 'react';
import { useIntl } from 'react-intl';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';

export const ChannelSearchButton: FC = () => {
  const intl = useIntl();
  const { sidePanelStateAtom } = useChannelAtoms();
  const [sidePanelState, setSidePanelState] = useAtom(sidePanelStateAtom);

  const toggle = useCallback(() => {
    setSidePanelState((prev) => (prev === 'SEARCH' ? 'NONE' : 'SEARCH'));
  }, [setSidePanelState]);

  return (
    <PaneHeaderButton
      active={sidePanelState === 'SEARCH'}
      onClick={toggle}
      title={intl.formatMessage({ defaultMessage: 'Search messages' })}
    >
      <Search />
    </PaneHeaderButton>
  );
};
