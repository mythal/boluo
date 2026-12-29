import { ButtonInline } from '@boluo/ui/ButtonInline';
import { CopyableCode } from '@boluo/ui/CopyableCode';
import { Disclosure } from '@boluo/ui/Disclosure';
import { type FC, type ReactNode, useState } from 'react';
import { useOpenPane } from '../../hooks/useOpenPane';
import type { PaneData } from '../../state/pane-specs';

export interface HelpCommand {
  codes: readonly string[];
  description: ReactNode;
}

export const HelpCommandList: FC<{ commands: readonly HelpCommand[] }> = ({ commands }) => (
  <dl className="space-y-3 @xs:space-y-2">
    {commands.map(({ codes, description }) => (
      <div
        key={codes[0]}
        // Each command has its own grid, so only a fixed column keeps the descriptions aligned.
        className="grid gap-x-3 gap-y-1 @xs:grid-cols-[9.5rem_1fr] @xs:items-baseline"
      >
        <dt className="flex min-w-0 flex-wrap gap-1.5">
          {codes.map((code) => (
            <CopyableCode
              key={code}
              text={code}
              className="max-w-full px-1.5 py-0.5 font-mono text-xs break-all"
            />
          ))}
        </dt>
        <dd className="text-text-secondary min-w-0">{description}</dd>
      </div>
    ))}
  </dl>
);

export const HelpText: FC<{ children: ReactNode }> = ({ children }) => (
  <p className="text-text-secondary">{children}</p>
);

export const HelpTab: FC<{ children: ReactNode }> = ({ children }) => (
  <div className="p-pane max-w-xl space-y-8 text-sm">{children}</div>
);

interface HelpSectionProps {
  title: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}

export const HelpSection: FC<HelpSectionProps> = ({ title, action, children }) => (
  <section className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-base font-bold">{title}</h3>
      {action}
    </div>
    {children}
  </section>
);

export const HelpCollapsedSection: FC<Omit<HelpSectionProps, 'action'>> = ({ title, children }) => {
  const [open, setOpen] = useState(false);
  return (
    <Disclosure
      variant="section"
      label={title}
      open={open}
      onToggle={() => setOpen((value) => !value)}
    >
      <div className="space-y-3 pb-4">{children}</div>
    </Disclosure>
  );
};

export const HelpPaneButton: FC<{ pane: PaneData; icon: ReactNode; children: ReactNode }> = ({
  pane,
  icon,
  children,
}) => {
  const openPane = useOpenPane();
  return (
    <ButtonInline small onClick={() => openPane(pane)}>
      {icon}
      {children}
    </ButtonInline>
  );
};
