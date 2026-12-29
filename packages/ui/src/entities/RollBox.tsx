import { createContext, type FC, type ReactNode, use } from 'react';

const IsInBoxContext = createContext(false);

interface Props {
  children: ReactNode;
}

export const RollBox: FC<Props> = ({ children }) => {
  const isInBox = use(IsInBoxContext);
  if (isInBox) return <span className="text-sm">{children}</span>;
  return (
    <span className="RollBox bg-surface-default/50 border-border-subtle hover:bg-surface-interactive-hover hover:border-border-default rounded-sm border px-1 py-px text-sm">
      <IsInBoxContext value={true}>{children}</IsInBoxContext>
    </span>
  );
};
