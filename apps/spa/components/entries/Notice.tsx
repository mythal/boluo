import { type FC, type ReactNode } from 'react';

export const Notice: FC<{ children: ReactNode }> = ({ children }) => (
  <div className="border-state-warning-border bg-state-warning-bg/50 text-state-warning-text rounded-sm border px-3 py-2 text-sm">
    {children}
  </div>
);
