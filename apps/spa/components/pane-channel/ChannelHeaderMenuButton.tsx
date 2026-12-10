import { type FC } from 'react';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { useAtomValue } from 'jotai';
import { PaneHeaderMoreButton } from '../PaneHeaderMoreButton';

interface Props {
  on: boolean;
  toggle: () => void;
}

const Dot: FC = () => (
  <div className="Dot absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-blue-600 shadow-md" />
);

export const ChannelHeaderMoreButton: FC<Props> = ({ on, toggle }) => {
  const { filterAtom } = useChannelAtoms();
  const filter = useAtomValue(filterAtom);
  return <PaneHeaderMoreButton on={on} toggle={toggle} indicator={filter !== 'ALL' && <Dot />} />;
};
