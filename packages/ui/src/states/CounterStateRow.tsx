import Edit from '@boluo/icons/Edit';
import Minus from '@boluo/icons/Minus';
import Plus from '@boluo/icons/Plus';
import clsx from 'clsx';
import { type FC, type ReactNode, useEffect, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useIsTouch } from '../hooks/useIsTouch';
import { EntryName } from '../entities/EntityComponentReport';
import { clampCounterStep, parseInlineCounterInput } from './counterInput';

export interface CounterStateValueMeta {
  isDelta: boolean;
  delta: number;
}

export interface CounterStateRowProps {
  entryKey: string;
  displayName?: string;
  aliases?: readonly string[];
  value: number;
  min?: number | null;
  max?: number | null;
  onChangeValue?: (nextValue: number, meta: CounterStateValueMeta) => void;
  onEdit?: () => void;
  readOnly?: boolean;
  disabled?: boolean;
  dirty?: boolean;
  className?: string;
}

const BoundLabel: FC<{
  label: string;
  exceeded: boolean;
  className?: string;
  children: string;
}> = ({ label, exceeded, className, children }) => (
  <span
    title={label}
    className={clsx(
      'font-mono text-xs tabular-nums',
      exceeded ? 'text-state-warning-text font-semibold' : 'text-text-muted',
      className,
    )}
  >
    <span aria-hidden="true">{children}</span>
    <span className="sr-only">{label}</span>
  </span>
);

const gridCellClassName = 'border-border-subtle col-span-4 border-r border-b';

export const CounterStateRow: FC<CounterStateRowProps> = ({
  entryKey,
  displayName,
  aliases,
  value,
  min = null,
  max = null,
  onChangeValue,
  onEdit,
  readOnly = false,
  disabled = false,
  dirty = false,
  className,
}) => {
  const intl = useIntl();
  const isTouch = useIsTouch();
  const [draftText, setDraftText] = useState(String(value));
  const [isEditing, setIsEditing] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const hasTypedRef = useRef(false);
  const draftTextRef = useRef(String(value));
  const valueRef = useRef(value);
  const onChangeValueRef = useRef(onChangeValue);

  useEffect(() => {
    valueRef.current = value;
  }, [value]);
  useEffect(() => {
    onChangeValueRef.current = onChangeValue;
  }, [onChangeValue]);
  useEffect(() => {
    return () => {
      if (!hasTypedRef.current) return;
      hasTypedRef.current = false;
      const parsed = parseInlineCounterInput(draftTextRef.current, valueRef.current);
      if (parsed.ok && parsed.nextValue !== valueRef.current) {
        onChangeValueRef.current?.(parsed.nextValue, {
          isDelta: parsed.isDelta,
          delta: parsed.nextValue - valueRef.current,
        });
      }
    };
  }, []);

  const trimmedDisplayName = displayName?.trim() ?? '';
  const label = trimmedDisplayName || entryKey;
  const isUnderflow = min != null && value < min;
  const isOverflow = max != null && value > max;
  const isOutOfRange = isUnderflow || isOverflow;
  const progressRatio = max != null && max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;

  const atMin = min != null && value <= min;
  const atMax = max != null && value >= max;
  const interactive = !readOnly && !disabled && onChangeValue != null;

  const editLabel = intl.formatMessage({ defaultMessage: 'Edit {name}' }, { name: label });
  const keyLabel = intl.formatMessage({ defaultMessage: 'Key' });
  const aliasesLabel = intl.formatMessage({ defaultMessage: 'Aliases' });
  const tooltipLines = [
    `${keyLabel}: ${entryKey}`,
    aliases && aliases.length > 0 ? `${aliasesLabel}: ${aliases.join(', ')}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const inputHint = intl.formatMessage({
    defaultMessage: 'Type a number to set (use =-2 for negative), or -15 / +4 to adjust',
  });

  const commitDraft = () => {
    const hasTyped = hasTypedRef.current;
    hasTypedRef.current = false;
    setIsEditing(false);
    if (!hasTyped) {
      setInvalid(false);
      return;
    }
    const parsed = parseInlineCounterInput(draftText, value);
    setInvalid(!parsed.ok);
    if (!parsed.ok) return;
    if (parsed.nextValue !== value) {
      onChangeValue?.(parsed.nextValue, {
        isDelta: parsed.isDelta,
        delta: parsed.nextValue - value,
      });
    }
  };

  const handleStep = (delta: number) => {
    if (!interactive) return;
    const next = clampCounterStep(value, delta, min, max);
    if (next !== value) {
      setInvalid(false);
      onChangeValue(next, { isDelta: true, delta: next - value });
    }
  };

  const stepButtonClassName = clsx(
    'border-action-secondary-border bg-action-secondary-bg text-text-primary inline-flex cursor-pointer items-center justify-center rounded-xs border',
    isTouch ? 'h-8 min-w-12 px-2 text-sm' : 'h-6 w-6 @[30rem]:h-7 @[30rem]:w-7',
    'shadow-action-secondary-border shadow-[0_-1px_0_0_inset]',
    'hover:enabled:bg-action-secondary-bg-hover active:enabled:bg-action-secondary-bg-active active:enabled:shadow-[0_1px_0_0_inset]',
    'disabled:cursor-not-allowed disabled:opacity-40',
  );

  return (
    <div
      data-state-key={entryKey}
      className={clsx(
        'CounterStateRow group/state relative grid grid-cols-subgrid items-center overflow-hidden px-2.5 py-1.5 transition-colors @[30rem]:px-3 @[30rem]:py-2',
        gridCellClassName,
        isOutOfRange ? 'bg-state-warning-bg/40' : 'bg-surface-default hover:bg-surface-muted/45',
        className,
      )}
    >
      <div className="min-w-0 pr-1.5">
        <div className="flex min-w-0 items-center justify-between gap-1">
          <div className="flex min-w-0 items-center">
            <EntryName
              entryKey={entryKey}
              displayName={trimmedDisplayName}
              titleLabel={tooltipLines}
              compact
              className="text-text-primary truncate text-xs font-medium @[30rem]:text-sm"
            />
            {onEdit != null && (
              <button
                type="button"
                disabled={disabled}
                title={editLabel}
                aria-label={editLabel}
                onClick={onEdit}
                className="text-text-muted hover:enabled:text-text-primary focus-visible:outline-border-focus h-5 w-0 shrink-0 cursor-pointer overflow-hidden rounded-xs group-focus-within/state:w-5 group-hover/state:w-5 focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Edit className="mx-auto h-3 w-3 @[30rem]:h-3.5 @[30rem]:w-3.5" />
              </button>
            )}
          </div>
          {isUnderflow && (
            <BoundLabel
              label={`${intl.formatMessage({ defaultMessage: 'Min' })} ${min}`}
              exceeded
              className="shrink-0"
            >
              {`${min} ≤`}
            </BoundLabel>
          )}
        </div>
        {invalid && (
          <div className="text-state-danger-text mt-0.5 text-[10px] leading-tight">
            <FormattedMessage defaultMessage="Enter an integer or -15 / +4" />
          </div>
        )}
      </div>

      {readOnly ? (
        <span className="text-text-primary text-right font-mono text-xs font-semibold tabular-nums @[30rem]:text-sm">
          {value}
        </span>
      ) : (
        <input
          type="text"
          inputMode="text"
          disabled={disabled}
          aria-label={`${label} (${entryKey})`}
          title={inputHint}
          value={isEditing ? draftText : String(value)}
          onFocus={(event) => {
            hasTypedRef.current = false;
            setIsEditing(true);
            setInvalid(false);
            draftTextRef.current = String(value);
            setDraftText(String(value));
            event.currentTarget.select();
          }}
          onChange={(event) => {
            hasTypedRef.current = true;
            draftTextRef.current = event.target.value;
            setDraftText(event.target.value);
            if (invalid) setInvalid(false);
          }}
          onBlur={commitDraft}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === 'Enter') {
              event.currentTarget.blur();
            } else if (event.key === 'Escape') {
              hasTypedRef.current = false;
              event.currentTarget.blur();
            }
          }}
          className={clsx(
            'h-6 w-12 rounded-xs border px-1.5 py-0 text-right font-mono text-xs tabular-nums transition-colors @[30rem]:h-7 @[30rem]:w-14 @[30rem]:text-sm pointer-coarse:h-7 pointer-coarse:w-14',
            'text-text-primary ring-border-focus focus:ring-1 focus:outline-none',
            'disabled:cursor-not-allowed disabled:opacity-50',
            invalid
              ? 'border-state-danger-border bg-state-danger-bg'
              : dirty
                ? 'border-brand-strong bg-surface-unit hover:enabled:border-brand-strong'
                : 'border-border-default bg-surface-unit hover:enabled:border-border-strong',
          )}
        />
      )}

      {max != null ? (
        <BoundLabel
          label={`${intl.formatMessage({ defaultMessage: 'Max' })} ${max}`}
          exceeded={isOverflow}
          className="pl-1 text-left"
        >
          {`/${max}`}
        </BoundLabel>
      ) : (
        <span aria-hidden="true" />
      )}

      {readOnly ? (
        <span aria-hidden="true" />
      ) : (
        <div className={clsx('flex items-center', isTouch ? 'gap-1.5 pl-1.5' : 'gap-1 pl-1.5')}>
          <button
            type="button"
            disabled={disabled || atMin}
            aria-label={intl.formatMessage({ defaultMessage: 'Decrease {name}' }, { name: label })}
            onClick={() => handleStep(-1)}
            className={stepButtonClassName}
          >
            {isTouch ? (
              <FormattedMessage
                defaultMessage="Dec"
                description="Short label of a button that decreases the value of a state by one."
              />
            ) : (
              <Minus className="h-3 w-3" />
            )}
          </button>
          <button
            type="button"
            disabled={disabled || atMax}
            aria-label={intl.formatMessage({ defaultMessage: 'Increase {name}' }, { name: label })}
            onClick={() => handleStep(1)}
            className={stepButtonClassName}
          >
            {isTouch ? (
              <FormattedMessage
                defaultMessage="Inc"
                description="Short label of a button that increases the value of a state by one."
              />
            ) : (
              <Plus className="h-3 w-3" />
            )}
          </button>
        </div>
      )}

      {max != null && max > 0 && (
        <div
          aria-hidden="true"
          className="bg-brand-strong/15 pointer-events-none absolute inset-x-0 bottom-0 h-[2px]"
        >
          <div
            className={clsx(
              'h-full transition-[width] duration-150',
              isOutOfRange ? 'bg-state-warning-border' : 'bg-brand-strong/75',
            )}
            style={{ width: `${Math.round(progressRatio * 100)}%` }}
          />
        </div>
      )}
    </div>
  );
};

export interface CharacterStateGridProps {
  columns?: 'auto' | 1;
  children: ReactNode;
  className?: string;
}

export const CharacterStateGrid: FC<CharacterStateGridProps> = ({
  columns = 'auto',
  children,
  className,
}) => (
  <div
    className={clsx(
      'CharacterStateGrid border-border-default bg-surface-default @container overflow-hidden rounded-sm border',
      className,
    )}
  >
    <div
      className={clsx(
        '-mr-px -mb-px grid',
        columns === 1
          ? 'grid-cols-[minmax(0,1fr)_auto_auto_auto]'
          : 'grid-cols-[minmax(0,1fr)_auto_auto_auto] @[28rem]:grid-cols-[repeat(2,minmax(0,1fr)_auto_auto_auto)]',
      )}
    >
      {children}
    </div>
  </div>
);

/** A full-width cell for `CharacterStateGrid` content that isn't a `CounterStateRow`. */
export const CharacterStateGridCell: FC<{ children: ReactNode }> = ({ children }) => (
  <div
    className={clsx(
      gridCellClassName,
      'bg-surface-default flex min-w-0 items-center justify-between gap-2 px-2.5 py-1.5 text-xs @[30rem]:px-3 @[30rem]:py-2 @[30rem]:text-sm',
    )}
  >
    {children}
  </div>
);
