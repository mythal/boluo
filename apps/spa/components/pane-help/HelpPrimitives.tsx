import ArrowRight from '@boluo/icons/ArrowRight';
import { link } from '@boluo/ui/classes';
import { CopyableCode } from '@boluo/ui/CopyableCode';
import clsx from 'clsx';
import { useSetAtom } from 'jotai';
import { type FC, type ReactNode } from 'react';
import { useOpenPane } from '../../hooks/useOpenPane';
import { helpTabAtom, type HelpTabId } from '../../state/help.atoms';
import type { PaneData } from '../../state/pane-specs';

export interface HelpSyntaxItem {
  code: string;
  description: ReactNode;
}

export type HelpSyntaxLayout = 'compact' | 'normal' | 'wide';

interface HelpSyntaxListProps {
  lead?: ReactNode;
  items: readonly HelpSyntaxItem[];
  layout?: HelpSyntaxLayout;
  children?: ReactNode;
}

const LIST_GRID_CLASSES: Record<HelpSyntaxLayout, string> = {
  compact: 'grid-cols-[auto_1fr]',
  normal: '@xs:grid-cols-[auto_1fr]',
  wide: '@md:grid-cols-[auto_1fr]',
};

const ROW_GRID_CLASSES: Record<HelpSyntaxLayout, string> = {
  compact: 'col-span-2 grid-cols-subgrid items-baseline',
  normal: '@xs:col-span-2 @xs:grid-cols-subgrid @xs:items-baseline',
  wide: '@md:col-span-2 @md:grid-cols-subgrid @md:items-baseline',
};

export const HelpSyntaxList: FC<HelpSyntaxListProps> = ({
  lead,
  items,
  layout = 'normal',
  children,
}) => (
  <div className="space-y-2">
    {lead && <p className="text-text-secondary">{lead}</p>}
    <dl
      className={clsx(
        'border-border-subtle divide-border-subtle grid divide-y rounded border',
        LIST_GRID_CLASSES[layout],
      )}
    >
      {items.map(({ code, description }) => (
        <div
          key={code}
          className={clsx('grid gap-x-3 gap-y-1 px-3 py-2', ROW_GRID_CLASSES[layout])}
        >
          <dt className="min-w-0">
            <CopyableCode
              text={code}
              className="inline-block max-w-full px-1.5 py-0.5 font-mono text-xs break-all"
            />
          </dt>
          <dd className="text-text-secondary min-w-0 leading-relaxed">{description}</dd>
        </div>
      ))}
    </dl>
    {children}
  </div>
);

interface HelpSectionProps {
  title: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}

export const HelpSection: FC<HelpSectionProps> = ({ title, icon, action, children }) => (
  <section className="space-y-3.5 py-5 first:pt-0 last:pb-0">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h3 className="text-text-primary flex items-center gap-1.5 text-base font-bold">
        {icon != null && (
          <span className="text-brand-strong inline-flex h-4 w-4 shrink-0 items-center justify-center [&>svg]:h-4 [&>svg]:w-4">
            {icon}
          </span>
        )}
        <span>{title}</span>
      </h3>
      {action != null && <div className="text-xs">{action}</div>}
    </div>
    {children}
  </section>
);

interface HelpConceptCardProps {
  icon: ReactNode;
  title: ReactNode;
  action?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}

export const HelpConceptCard: FC<HelpConceptCardProps> = ({
  icon,
  title,
  action,
  footer,
  children,
}) => (
  <section className="border-border-subtle bg-surface-default/50 space-y-2.5 rounded border p-3">
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <h3 className="text-text-primary flex items-center gap-1.5 text-sm font-bold">
        <span className="text-brand-strong inline-flex h-4 w-4 shrink-0 items-center justify-center [&>svg]:h-4 [&>svg]:w-4">
          {icon}
        </span>
        <span>{title}</span>
      </h3>
      {action != null && <div className="text-xs">{action}</div>}
    </div>
    <div className="text-text-secondary space-y-2 leading-relaxed">{children}</div>
    {footer != null && (
      <div className="border-border-subtle flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t pt-2 text-xs">
        {footer}
      </div>
    )}
  </section>
);

export const HelpPaneLink: FC<{
  pane: PaneData;
  icon?: ReactNode;
  children: ReactNode;
}> = ({ pane, icon, children }) => {
  const openPane = useOpenPane();
  return (
    <button
      type="button"
      className={clsx(
        link,
        'focus-visible:outline-border-focus inline-flex cursor-pointer items-center gap-1 font-medium underline-offset-2 focus-visible:rounded-xs focus-visible:outline-2',
      )}
      onClick={() => openPane(pane)}
    >
      {icon != null && (
        <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center [&>svg]:h-3.5 [&>svg]:w-3.5">
          {icon}
        </span>
      )}
      <span>{children}</span>
      <ArrowRight className="h-3 w-3 shrink-0" />
    </button>
  );
};

export const HelpTabLink: FC<{ tab: HelpTabId; children: ReactNode }> = ({ tab, children }) => {
  const setTab = useSetAtom(helpTabAtom);
  // A <button> is always laid out as one box, which lets a line end between "（" and the link.
  return (
    <span
      role="button"
      tabIndex={0}
      className={clsx(
        link,
        'focus-visible:outline-border-focus cursor-pointer whitespace-nowrap focus-visible:rounded-xs focus-visible:outline-2',
      )}
      onClick={() => setTab(tab)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          setTab(tab);
        }
      }}
    >
      {children}
    </span>
  );
};
