import { type FC, type ReactNode } from 'react';

interface Props {
  onClick: () => void;
  children: ReactNode;
}

export const DiceMenuItem: FC<Props> = ({ onClick, children }) => (
  <button
    type="button"
    onClick={onClick}
    className="hover:bg-surface-interactive-hover focus-visible:ring-border-focus flex w-full cursor-pointer flex-wrap items-center gap-x-2 rounded-sm px-2 py-1.5 text-left wrap-anywhere focus-visible:ring-2 focus-visible:outline-none"
  >
    {children}
  </button>
);
