import ChevronDown from '@boluo/icons/ChevronDown';
import ChevronRight from '@boluo/icons/ChevronRight';
import type { FC, ReactNode } from 'react';

interface Props {
  title: ReactNode;
  folded: boolean;
  onToggleFold: () => void;
  actions?: ReactNode;
}

export const SidebarSectionHeader: FC<Props> = ({ title, folded, onToggleFold, actions }) => {
  return (
    <div className="text-text-secondary flex items-center gap-1 px-4 py-2 text-sm">
      <button
        type="button"
        aria-expanded={!folded}
        onClick={onToggleFold}
        className="hover:text-text-primary flex min-w-0 grow cursor-pointer items-center gap-1 text-left"
      >
        <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center">
          {folded ? <ChevronRight /> : <ChevronDown />}
        </span>
        <span className="truncate">{title}</span>
      </button>
      {actions}
    </div>
  );
};
