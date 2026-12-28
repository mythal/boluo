import Archive from '@boluo/icons/Archive';
import { useAtom } from 'jotai';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import Icon from '@boluo/ui/Icon';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';

export const ChannelHeaderFilterShowArchive: FC = () => {
  const { showArchivedAtom } = useChannelAtoms();
  const [show, setShow] = useAtom(showArchivedAtom);
  return (
    <PaneHeaderButton
      className="ChannelHeaderFilterShowArchive"
      active={show}
      onClick={() => setShow((x) => !x)}
    >
      <Icon icon={Archive} />
      <FormattedMessage defaultMessage="Include Archived" />
    </PaneHeaderButton>
  );
};
