import { type FC } from 'react';
import { Button } from './Button';
import { LampSwitch } from './LampSwitch';

interface Props {
  on: boolean;
  small?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}

export const ButtonWithLamp: FC<Props> = ({ on, small, onClick, children }) => {
  return (
    <Button small={small} aria-pressed={on} onClick={onClick} className="relative">
      {children}
      <LampSwitch isOn={on} />
    </Button>
  );
};
