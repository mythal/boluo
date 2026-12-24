import { type ReactNode, type RefObject, type SyntheticEvent, useRef, useState } from 'react';
import { componentRefsMatch } from '@boluo/components/ref';
import { readCounterReportItem } from '@boluo/components/counter';
import type {
  ComponentRef,
  ComponentReport,
  ComponentSnapshot,
  ComponentChangePreview,
  ComponentReportEntity,
} from '@boluo/api';
import { FormattedMessage, useIntl } from 'react-intl';
import {
  FloatingFocusManager,
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  shift,
  size,
  useDismiss,
  useFloating,
  useInteractions,
  useRole,
} from '@floating-ui/react';
import clsx from 'clsx';
import ChevronDown from '@boluo/icons/ChevronDown';
import Close from '@boluo/icons/Close';
import Variable from '@boluo/icons/Variable';
import Trash from '@boluo/icons/Trash';
import Icon from '../Icon';
import { Result } from './Result';
import { Spinner } from '../Spinner';
import { useCopyText } from '../hooks/useCopyText';
import { useFloatingSetters } from '../hooks/useFloatingSetters';
import { TooltipBox } from '../TooltipBox';

const stopPropagation = (event: SyntheticEvent) => {
  event.stopPropagation();
};

const COMPACT_THRESHOLD = 5;
const DEFAULT_VISIBLE_ITEMS = 12;
const PREVIEW_MID_VISIBLE_ITEMS = 6;
const PREVIEW_WIDE_VISIBLE_ITEMS = 8;
const NARROW_VISIBLE_ITEMS = 5;
const MIN_HIDDEN_TO_COLLAPSE = 2;

export const EntryName = ({
  entryKey,
  displayName,
  compact = false,
  showKey = !compact,
  titleLabel,
  className,
}: {
  entryKey: string;
  displayName?: string;
  compact?: boolean;
  showKey?: boolean;
  titleLabel?: string;
  className?: string;
}) => {
  const intl = useIntl();
  const { copied, copy } = useCopyText();
  const { refs, floatingStyles } = useFloating({
    open: copied,
    placement: 'top',
    middleware: [offset(6), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  const fullLabel =
    titleLabel ??
    (displayName && displayName !== entryKey ? `${displayName} (${entryKey})` : entryKey);
  return (
    <>
      <button
        type="button"
        ref={setReference}
        className={clsx(
          'focus-visible:outline-border-focus min-w-0 cursor-pointer rounded-sm text-left wrap-break-word hover:underline focus-visible:outline-2',
          className,
        )}
        title={
          compact && !showKey
            ? intl.formatMessage(
                { defaultMessage: '{label} — Click to copy' },
                { label: fullLabel },
              )
            : intl.formatMessage({ defaultMessage: 'Click to copy' })
        }
        aria-label={intl.formatMessage(
          { defaultMessage: 'Copy entry key {key}' },
          { key: entryKey },
        )}
        onClick={(event) => {
          event.stopPropagation();
          void copy(entryKey);
        }}
        onDoubleClick={stopPropagation}
        onPointerDown={stopPropagation}
      >
        {displayName || entryKey}
        {showKey && displayName && displayName !== entryKey && (
          <span className="text-text-muted ml-1">({entryKey})</span>
        )}
      </button>
      <TooltipBox defaultStyle show={copied} ref={setFloating} style={floatingStyles} role="status">
        <FormattedMessage defaultMessage="Copied" />
      </TooltipBox>
    </>
  );
};

export const formatCounterSide = (value: number, max?: number | null): string =>
  max != null ? `${value}/${max}` : `${value}`;

interface CounterSide {
  value: number;
  min?: number | null;
  max?: number | null;
}

export const CounterArrowValue = ({
  before,
  after,
  undecided = false,
  className,
}: {
  before: CounterSide | null;
  after: CounterSide;
  /** The value in `after` is a placeholder until the dice are rolled. */
  undecided?: boolean;
  className?: string;
}) => {
  const afterMaxSuffix = after.max != null ? `/${after.max}` : '';
  if (before == null) {
    return (
      <span className={clsx('inline-flex items-baseline gap-1 font-mono tabular-nums', className)}>
        <Result final noEqual>
          {undecided ? '??' : after.value}
        </Result>
        {afterMaxSuffix && <span className="text-text-muted font-normal">{afterMaxSuffix}</span>}
        <span className="text-text-muted font-sans text-xs whitespace-nowrap">
          (<FormattedMessage defaultMessage="Created" />)
        </span>
      </span>
    );
  }
  const beforeMax = before.max ?? null;
  const afterMax = after.max ?? null;
  const showBeforeMax = beforeMax !== afterMax;
  const beforeMin = before.min ?? null;
  const afterMin = after.min ?? null;
  const minChanged = beforeMin !== afterMin;
  const onlyMinChanged = minChanged && !showBeforeMax && before.value === after.value && !undecided;
  return (
    <span className={clsx('inline-flex items-baseline gap-1 font-mono tabular-nums', className)}>
      {!onlyMinChanged && (
        <>
          <span className="text-text-muted">
            {formatCounterSide(before.value, showBeforeMax ? beforeMax : null)}
          </span>
          <span className="text-text-muted" aria-hidden="true">
            →
          </span>
        </>
      )}
      <span className="whitespace-nowrap">
        <Result final noEqual>
          {undecided ? '??' : after.value}
        </Result>
        {afterMaxSuffix && <span className="text-text-muted font-normal">{afterMaxSuffix}</span>}
      </span>
      {minChanged && (
        <span className="text-text-muted font-sans text-xs whitespace-nowrap">
          (<FormattedMessage defaultMessage="Min" />{' '}
          {beforeMin ?? <FormattedMessage defaultMessage="No limit" />} →{' '}
          {afterMin ?? <FormattedMessage defaultMessage="No limit" />})
        </span>
      )}
    </span>
  );
};

export interface EntityComponentReportProps {
  entity: ComponentReportEntity;
  source?: string;
  scopeNames?: Readonly<Partial<Record<string, string>>>;
  /** Actual committed history. Estimates are carried by ChangePreview entities. */
  changes?: ComponentChangePreview[];
  preview?: boolean;
  /** Loading state of committed history for Change reports. */
  loadState?: 'ready' | 'loading' | 'error';
}

const reportForScope = (report: ComponentReport, scopeId: string): ComponentReport => {
  switch (report.type) {
    case 'Change':
      return { ...report, items: report.items.filter((item) => item.scopeId === scopeId) };
    case 'Snapshot':
      return {
        ...report,
        items: report.items.filter((item) => item.component.scopeId === scopeId),
      };
    case 'ChangePreview':
      return {
        ...report,
        items: report.items.filter((item) => item.component.scopeId === scopeId),
      };
  }
};

type ReportLoadStatus = 'loading' | 'error' | 'unconfirmed';

const ReportStatus = ({ status }: { status: ReportLoadStatus }) => {
  const intl = useIntl();
  if (status === 'loading') {
    return (
      <span title={intl.formatMessage({ defaultMessage: 'Loading result…' })}>
        <Spinner />
        <span className="sr-only">
          <FormattedMessage defaultMessage="Loading result…" />
        </span>
      </span>
    );
  }
  if (status === 'error') {
    const label = intl.formatMessage({ defaultMessage: 'Could not load component changes.' });
    return (
      <span title={label} aria-label={label}>
        <FormattedMessage defaultMessage="Failed" />
      </span>
    );
  }
  const label = intl.formatMessage({ defaultMessage: 'Change not confirmed' });
  return (
    <span title={label} aria-label={label}>
      <FormattedMessage defaultMessage="Unconfirmed" />
    </span>
  );
};

interface ResolvedScopeReport {
  references: ComponentRef[];
  items: Array<ComponentSnapshot | ComponentChangePreview>;
  state: ReportLoadStatus | undefined;
  statusReferences: Array<ComponentRef | null>;
  totalRowCount: number;
}

const resolveScopeReport = (
  report: ComponentReport,
  changes: ComponentChangePreview[] | undefined,
  loadState: 'ready' | 'loading' | 'error',
): ResolvedScopeReport => {
  const references = report.type === 'Change' ? report.items : [];
  const resolved = (changes ?? []).filter((change) =>
    references.some((reference) => componentRefsMatch(reference, change.component)),
  );
  const missing = references.filter(
    (target) => !resolved.some((change) => componentRefsMatch(target, change.component)),
  );
  const items = report.type === 'Change' ? resolved : report.items;
  let state: ReportLoadStatus | undefined;
  if (report.type === 'Change') {
    if (loadState !== 'ready') state = loadState;
    else if (missing.length > 0) state = 'unconfirmed';
  }
  const statusReferences = state ? (missing.length ? missing : [null]) : [];
  const totalRowCount = items.length + statusReferences.length;
  return { references, items, state, statusReferences, totalRowCount };
};

export const EntityComponentReport = (props: EntityComponentReportProps) => {
  const { entity, scopeNames, changes, loadState = 'ready', source, preview = false } = props;
  const { report } = entity;
  const scopeIds = [
    ...new Set(
      report.items.map((item) => ('component' in item ? item.component.scopeId : item.scopeId)),
    ),
  ];
  if (scopeIds.length === 0) {
    return (
      <ComponentReportGroup
        entity={entity}
        source={source}
        preview={preview}
        resolved={resolveScopeReport(report, changes, loadState)}
      />
    );
  }
  const scopedReports = scopeIds.map((scopeId) => {
    const scopedReport = reportForScope(report, scopeId);
    const resolved = resolveScopeReport(scopedReport, changes, loadState);
    return { scopeId, scopedReport, resolved };
  });
  const hasCompactGroup = scopedReports.some(
    ({ resolved }) => resolved.totalRowCount > COMPACT_THRESHOLD,
  );
  return (
    <span
      className={clsx(
        'max-w-full flex-wrap items-start gap-2 align-middle',
        hasCompactGroup ? 'flex w-full' : 'inline-flex',
      )}
    >
      {scopedReports.map(({ scopeId, scopedReport, resolved }) => (
        <ComponentReportGroup
          key={scopeId}
          entity={{ ...entity, report: scopedReport }}
          source={source}
          preview={preview}
          scopeName={scopeNames?.[scopeId]}
          resolved={resolved}
        />
      ))}
    </span>
  );
};

const ComponentReportRow = ({
  component,
  compact = false,
  showKey = !compact,
}: {
  component: ComponentSnapshot | ComponentChangePreview;
  compact?: boolean;
  showKey?: boolean;
}) => {
  const intl = useIntl();
  const item = readCounterReportItem(component);
  const { component: target } = component;
  const snapshot = 'payload' in component;

  const name = (
    <span className={clsx('inline-flex min-w-0 items-center', !compact && 'gap-1 pr-3')}>
      <EntryName
        entryKey={target.key}
        displayName={component.displayName}
        compact={compact}
        showKey={showKey}
      />
    </span>
  );

  if (!item) {
    const unsupportedLabel = intl.formatMessage({ defaultMessage: 'Unsupported component' });
    const unsupported = (
      <span
        className={clsx(
          'text-text-muted text-right',
          compact ? 'ml-auto shrink-0 text-xs whitespace-nowrap' : 'col-span-2',
        )}
        title={unsupportedLabel}
        aria-label={unsupportedLabel}
      >
        <FormattedMessage defaultMessage="Unsupported" />
      </span>
    );
    return compact ? (
      <>
        {name}
        {unsupported}
      </>
    ) : (
      <span className="contents">
        {name}
        {unsupported}
      </span>
    );
  }

  if (item.after == null) {
    const deleted = (
      <span
        className={clsx(
          'text-text-muted inline-flex items-center gap-1 font-sans text-xs',
          compact ? 'ml-auto shrink-0 whitespace-nowrap' : 'col-span-2 justify-end',
        )}
      >
        <Icon icon={Trash} />
        <FormattedMessage defaultMessage="Deleted" />
      </span>
    );
    return compact ? (
      <>
        {name}
        {deleted}
      </>
    ) : (
      <span className="contents">
        {name}
        <span className="contents font-mono tabular-nums">{deleted}</span>
      </span>
    );
  }

  if (!snapshot) {
    return compact ? (
      <>
        {name}
        <span className="ml-auto max-w-full min-w-0 text-right">
          <CounterArrowValue
            before={item.before}
            after={item.after}
            undecided={component.undecided}
            className="flex-wrap justify-end"
          />
        </span>
      </>
    ) : (
      <span className="contents">
        {name}
        <span className="col-span-2 text-right whitespace-nowrap">
          <CounterArrowValue
            before={item.before}
            after={item.after}
            undecided={component.undecided}
          />
        </span>
      </span>
    );
  }

  const valueContent = (
    <Result final noEqual>
      {item.after.value}
    </Result>
  );

  const maxContent = item.after.max != null && `/ ${item.after.max}`;

  if (compact) {
    return (
      <>
        {name}
        <span className="ml-auto max-w-full min-w-0 text-right font-mono tabular-nums">
          <span className="inline-block max-w-full wrap-anywhere">{valueContent}</span>
          {item.after.max != null && (
            <>
              {' '}
              <span className="text-text-muted inline-block max-w-full wrap-anywhere">
                {maxContent}
              </span>
            </>
          )}
        </span>
      </>
    );
  }

  return (
    <span className="contents">
      {name}
      <span className="contents font-mono tabular-nums">
        <span
          className={clsx('text-right whitespace-nowrap', item.after.max == null && 'col-span-2')}
        >
          {valueContent}
        </span>
        {maxContent && <span className="text-text-muted whitespace-nowrap">{maxContent}</span>}
      </span>
    </span>
  );
};

const ComponentReportHeader = ({
  title,
  isPreview,
  status,
  statusVisibility,
  count,
  onClose,
}: {
  title: ReactNode;
  isPreview: boolean;
  status?: ReportLoadStatus;
  statusVisibility?: string;
  count?: number;
  onClose?: () => void;
}) => {
  const intl = useIntl();
  const hasTrailing = status != null || count != null || onClose != null;
  return (
    <span className="bg-surface-muted text-text-secondary border-border-default flex shrink-0 items-center gap-1.5 border-b px-2 py-1 text-xs">
      <Icon icon={Variable} />
      {title}
      {isPreview && (
        <span className="text-text-muted ml-1">
          <FormattedMessage defaultMessage="Preview" />
        </span>
      )}
      {hasTrailing && (
        <span className="ml-auto flex shrink-0 items-center gap-2 pl-3">
          {status != null && (
            <span
              role="status"
              className={clsx('text-text-muted items-center', statusVisibility ?? 'inline-flex')}
            >
              <ReportStatus status={status} />
            </span>
          )}
          {count != null && <span className="tabular-nums">{count}</span>}
          {onClose && (
            <button
              type="button"
              className="hover:bg-surface-interactive-hover active:bg-surface-interactive-active text-text-secondary focus-visible:outline-border-focus -my-0.5 -mr-1 inline-flex cursor-pointer items-center justify-center rounded-sm p-0.5 transition-colors focus-visible:outline-2"
              aria-label={intl.formatMessage({ defaultMessage: 'Close' })}
              title={intl.formatMessage({ defaultMessage: 'Close' })}
              onClick={onClose}
            >
              <Icon icon={Close} />
            </button>
          )}
        </span>
      )}
    </span>
  );
};

const compactCellDisplayClass = (
  index: number,
  narrowLimit?: number,
  midLimit?: number,
): string => {
  if (midLimit != null && index >= midLimit) return 'hidden @[46rem]:flex';
  if (narrowLimit != null && index >= narrowLimit) return 'hidden @[22rem]:flex';
  return 'flex';
};

const findAmbiguousLabels = (
  items: ReadonlyArray<ComponentSnapshot | ComponentChangePreview>,
): ReadonlySet<string> => {
  const keysByLabel = new Map<string, Set<string>>();
  for (const item of items) {
    const label = item.displayName || item.component.key;
    const identity = item.component.entryId ?? item.component.key;
    let keys = keysByLabel.get(label);
    if (!keys) {
      keys = new Set();
      keysByLabel.set(label, keys);
    }
    keys.add(identity);
  }
  const ambiguous = new Set<string>();
  for (const [label, keys] of keysByLabel) {
    if (keys.size > 1) ambiguous.add(label);
  }
  return ambiguous;
};

const CompactReportGrid = ({
  items,
  statusReferences,
  state,
  ambiguousLabels,
  narrowLimit,
  midLimit,
}: {
  items: ReadonlyArray<ComponentSnapshot | ComponentChangePreview>;
  statusReferences: ReadonlyArray<ComponentRef | null>;
  state: ReportLoadStatus | undefined;
  ambiguousLabels: ReadonlySet<string>;
  narrowLimit?: number;
  midLimit?: number;
}) => (
  <span className="block overflow-hidden">
    <span className="-mr-px -mb-px grid grid-cols-1 @[22rem]:grid-cols-2 @[34rem]:grid-cols-3 @[46rem]:grid-cols-4">
      {items.map((item, index) => {
        const { component } = item;
        // A report can contain several changes to the same component.
        const key = `${component.scopeId}:${component.entryId ?? component.key}:${component.componentType}:${index}`;
        const label = item.displayName || component.key;
        return (
          <span
            key={key}
            className={clsx(
              'border-border-subtle hover:bg-surface-muted/60 min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 border-r border-b px-2 py-1',
              compactCellDisplayClass(index, narrowLimit, midLimit),
            )}
          >
            <ComponentReportRow component={item} compact showKey={ambiguousLabels.has(label)} />
          </span>
        );
      })}
      {state &&
        statusReferences.map((reference, index) => {
          const rowIndex = items.length + index;
          return (
            <span
              className={clsx(
                'border-border-subtle min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 border-r border-b px-2 py-1',
                compactCellDisplayClass(rowIndex, narrowLimit, midLimit),
              )}
              key={
                reference
                  ? `${reference.scopeId}:${reference.entryId ?? reference.key}:${reference.componentType}`
                  : 'status'
              }
            >
              <span className="min-w-0 wrap-break-word">{reference?.key}</span>
              <span
                role="status"
                className="text-text-muted ml-auto inline-flex shrink-0 items-center justify-end text-right text-xs"
              >
                <ReportStatus status={state} />
              </span>
            </span>
          );
        })}
    </span>
  </span>
);

const CollapseOverlayButton = ({
  buttonRef,
  expanded,
  narrowHidden,
  midHidden,
  wideHidden,
  onToggle,
}: {
  buttonRef: RefObject<HTMLButtonElement | null>;
  expanded: boolean;
  narrowHidden: number | null;
  midHidden: number | null;
  wideHidden: number | null;
  onToggle: () => void;
}) => {
  const buttonVisibility =
    wideHidden != null
      ? 'flex'
      : midHidden != null
        ? 'flex @[46rem]:hidden'
        : 'flex @[22rem]:hidden';

  const labels: Array<{ id: string; count: number; className?: string }> = [];
  if (wideHidden != null) {
    if (narrowHidden != null) {
      labels.push({ id: 'narrow', count: narrowHidden, className: '@[22rem]:hidden' });
    }
    if (midHidden != null && midHidden !== wideHidden) {
      labels.push({
        id: 'mid',
        count: midHidden,
        className: 'hidden @[22rem]:inline @[46rem]:hidden',
      });
      labels.push({ id: 'wide', count: wideHidden, className: 'hidden @[46rem]:inline' });
    } else {
      labels.push({ id: 'wide', count: wideHidden, className: 'hidden @[22rem]:inline' });
    }
  } else if (midHidden != null) {
    if (narrowHidden != null) {
      labels.push({ id: 'narrow', count: narrowHidden, className: '@[22rem]:hidden' });
    }
    labels.push({ id: 'mid', count: midHidden, className: 'hidden @[22rem]:inline' });
  } else if (narrowHidden != null) {
    labels.push({ id: 'narrow', count: narrowHidden });
  }

  return (
    <button
      ref={buttonRef}
      type="button"
      aria-expanded={expanded}
      aria-haspopup="dialog"
      className={clsx(
        'group text-text-secondary hover:text-text-primary focus-visible:outline-border-focus from-surface-raised/85 via-surface-raised/45 hover:from-surface-muted/85 hover:via-surface-muted/45 absolute inset-x-0 bottom-0 h-9 w-full cursor-pointer items-end justify-center bg-linear-to-t via-55% to-transparent px-2 pb-0.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2',
        buttonVisibility,
      )}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      onDoubleClick={stopPropagation}
      onPointerDown={stopPropagation}
    >
      <span className="bg-surface-raised/80 group-hover:bg-surface-muted/95 inline-flex items-center gap-1 rounded-full px-2 py-0.5 leading-none backdrop-blur-[1px] transition-colors">
        <Icon icon={ChevronDown} />
        {labels.map(({ id, count, className }) => (
          <span key={id} className={className}>
            <FormattedMessage defaultMessage="Show {count} more" values={{ count }} />
          </span>
        ))}
      </span>
    </button>
  );
};

const ComponentReportOverlay = ({
  reference,
  returnFocusRef,
  title,
  dialogLabel,
  isPreview,
  resolved,
  ambiguousLabels,
  onClose,
}: {
  reference: HTMLSpanElement;
  returnFocusRef: RefObject<HTMLElement | null>;
  title: ReactNode;
  dialogLabel: string;
  isPreview: boolean;
  resolved: ResolvedScopeReport;
  ambiguousLabels: ReadonlySet<string>;
  onClose: () => void;
}) => {
  const { refs, floatingStyles, context, isPositioned } = useFloating({
    open: true,
    onOpenChange: (open) => {
      if (!open) onClose();
    },
    elements: { reference },
    placement: 'bottom-start',
    middleware: [
      offset(({ rects }) => -rects.reference.height),
      shift({ mainAxis: true, crossAxis: true, padding: 12 }),
      size({
        padding: 12,
        apply({ rects, elements }) {
          const viewportWidth = elements.floating.ownerDocument.documentElement.clientWidth;
          const maxWidth =
            viewportWidth > 0 ? Math.max(0, viewportWidth - 24) : rects.reference.width;
          elements.floating.style.width = `${Math.min(rects.reference.width, maxWidth)}px`;
        },
      }),
    ],
    whileElementsMounted: autoUpdate,
  });
  const { setFloating } = useFloatingSetters(refs);
  const dismiss = useDismiss(context, {
    outsidePress: true,
    escapeKey: true,
    ancestorScroll: true,
  });
  const role = useRole(context, { role: 'dialog' });
  const { getFloatingProps } = useInteractions([dismiss, role]);

  return (
    <FloatingPortal>
      <FloatingFocusManager context={context} returnFocus={returnFocusRef}>
        <div
          ref={setFloating}
          style={floatingStyles}
          aria-label={dialogLabel}
          className={clsx(
            'EntityComponentReport font-ui bg-surface-raised border-border-strong text-text-primary z-overlay @container flex max-h-[min(32rem,calc(100dvh-1.5rem))] flex-col overflow-hidden rounded-sm border text-sm whitespace-normal not-italic shadow-xl',
            !isPositioned && 'opacity-0',
          )}
          {...getFloatingProps({
            onClick: stopPropagation,
            onDoubleClick: stopPropagation,
            onPointerDown: stopPropagation,
          })}
        >
          <ComponentReportHeader
            title={title}
            isPreview={isPreview}
            count={resolved.totalRowCount}
            onClose={onClose}
          />
          <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain">
            <CompactReportGrid
              items={resolved.items}
              statusReferences={resolved.statusReferences}
              state={resolved.state}
              ambiguousLabels={ambiguousLabels}
            />
          </div>
        </div>
      </FloatingFocusManager>
    </FloatingPortal>
  );
};

const ComponentReportGroup = ({
  entity,
  source,
  preview,
  scopeName,
  resolved,
}: {
  entity: ComponentReportEntity;
  source?: string;
  preview: boolean;
  scopeName?: string;
  resolved: ResolvedScopeReport;
}) => {
  const intl = useIntl();
  const cardRef = useRef<HTMLSpanElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [overlayReference, setOverlayReference] = useState<HTMLSpanElement | null>(null);
  const snapshot = entity.report.type === 'Snapshot';
  const isPreview = preview || entity.report.type === 'ChangePreview';
  const { references, items, state, statusReferences, totalRowCount } = resolved;
  const countersOnly = [...references, ...items.map((item) => item.component)].every(
    (target) => target.componentType === 'core/counter',
  );

  const isCompact = totalRowCount > COMPACT_THRESHOLD;
  const midVisibleLimit = isPreview ? PREVIEW_MID_VISIBLE_ITEMS : DEFAULT_VISIBLE_ITEMS;
  const wideVisibleLimit = isPreview ? PREVIEW_WIDE_VISIBLE_ITEMS : DEFAULT_VISIBLE_ITEMS;
  const wideHidden =
    totalRowCount >= wideVisibleLimit + MIN_HIDDEN_TO_COLLAPSE
      ? totalRowCount - wideVisibleLimit
      : null;
  const midHidden =
    totalRowCount >= midVisibleLimit + MIN_HIDDEN_TO_COLLAPSE
      ? totalRowCount - midVisibleLimit
      : null;
  const narrowHidden =
    isCompact && totalRowCount > NARROW_VISIBLE_ITEMS ? totalRowCount - NARROW_VISIBLE_ITEMS : null;
  const isCollapsible = wideHidden != null || midHidden != null || narrowHidden != null;
  if (overlayReference != null && !isCollapsible) {
    setOverlayReference(null);
  }

  const collapsedVisibleCount = wideHidden != null ? wideVisibleLimit : totalRowCount;
  const visibleItems = items.slice(0, collapsedVisibleCount);
  const visibleStatusReferences = statusReferences.slice(
    0,
    Math.max(0, collapsedVisibleCount - visibleItems.length),
  );
  const hasDistinctMidLimit = midHidden != null && midVisibleLimit !== wideVisibleLimit;
  const headerStatusVisibility =
    wideHidden != null
      ? 'inline-flex'
      : midHidden != null
        ? 'inline-flex @[46rem]:hidden'
        : 'inline-flex @[22rem]:hidden';

  let title: ReactNode;
  if (scopeName) {
    title = <span className="min-w-0 wrap-break-word">{scopeName}</span>;
  } else if (!countersOnly) {
    title = <FormattedMessage defaultMessage="Components" />;
  } else if (snapshot) {
    title = <FormattedMessage defaultMessage="Counters" />;
  } else {
    title = <FormattedMessage defaultMessage="Counter update" />;
  }
  const showCount = snapshot || isCompact || isCollapsible;
  const dialogLabel = scopeName ?? intl.formatMessage({ defaultMessage: 'Components' });
  const ambiguousLabels = isCompact ? findAmbiguousLabels(items) : new Set<string>();

  return (
    <>
      <span
        ref={cardRef}
        className={clsx(
          'EntityComponentReport font-ui bg-surface-raised border-border-strong text-text-primary max-w-full min-w-36 flex-col overflow-hidden rounded-sm border align-middle text-sm whitespace-normal not-italic shadow-sm',
          isCompact ? '@container flex w-full max-w-3xl' : 'inline-flex',
        )}
        title={source?.slice(entity.start, entity.start + entity.len) || undefined}
      >
        <ComponentReportHeader
          title={title}
          isPreview={isPreview}
          status={isCollapsible ? state : undefined}
          statusVisibility={headerStatusVisibility}
          count={showCount ? totalRowCount : undefined}
        />
        {totalRowCount > 0 &&
          (isCompact ? (
            <span className="relative isolate block overflow-hidden">
              <CompactReportGrid
                items={visibleItems}
                statusReferences={visibleStatusReferences}
                state={state}
                ambiguousLabels={ambiguousLabels}
                narrowLimit={narrowHidden != null ? NARROW_VISIBLE_ITEMS : undefined}
                midLimit={hasDistinctMidLimit ? midVisibleLimit : undefined}
              />
              {isCollapsible && (
                <CollapseOverlayButton
                  buttonRef={triggerRef}
                  expanded={overlayReference != null}
                  narrowHidden={narrowHidden}
                  midHidden={midHidden}
                  wideHidden={wideHidden}
                  onToggle={() =>
                    setOverlayReference((current) => (current ? null : cardRef.current))
                  }
                />
              )}
            </span>
          ) : (
            <span className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-2">
              {visibleItems.map((item, index) => {
                const { component } = item;
                // A report can contain several changes to the same component.
                const key = `${component.scopeId}:${component.entryId ?? component.key}:${component.componentType}:${index}`;
                return (
                  <span
                    key={key}
                    className="even:bg-surface-muted col-span-3 grid grid-cols-subgrid items-baseline px-2 py-1"
                  >
                    <ComponentReportRow component={item} />
                  </span>
                );
              })}
              {state &&
                visibleStatusReferences.map((reference) => (
                  <span
                    className="even:bg-surface-muted col-span-3 grid grid-cols-subgrid items-baseline px-2 py-1"
                    key={
                      reference
                        ? `${reference.scopeId}:${reference.entryId ?? reference.key}:${reference.componentType}`
                        : 'status'
                    }
                  >
                    <span className="min-w-0 pr-3 wrap-break-word">{reference?.key}</span>
                    <span
                      role="status"
                      className="text-text-muted col-span-2 inline-flex items-center justify-end text-right"
                    >
                      <ReportStatus status={state} />
                    </span>
                  </span>
                ))}
            </span>
          ))}
        {entity.report.items.length === 0 && !state && (
          <span className="text-text-muted px-2 py-2">
            <FormattedMessage defaultMessage="No components." />
          </span>
        )}
      </span>
      {overlayReference != null && isCollapsible && (
        <ComponentReportOverlay
          reference={overlayReference}
          returnFocusRef={triggerRef}
          title={title}
          dialogLabel={dialogLabel}
          isPreview={isPreview}
          resolved={resolved}
          ambiguousLabels={ambiguousLabels}
          onClose={() => setOverlayReference(null)}
        />
      )}
    </>
  );
};
