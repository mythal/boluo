import { KEY, keyCombo } from '@boluo/utils/keys';
import { Button } from '@boluo/ui/Button';
import { TextArea } from '@boluo/ui/TextInput';
import clsx from 'clsx';
import {
  type FC,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useIntl } from 'react-intl';
import { formatCoordinate } from '../coordinates';
import { type GridKind } from '../geometry';
import { type CellKey, type Point, cellKey } from '../model';
import { MAX_TEXT_GRAPHEMES, MAX_TEXT_INPUT_LENGTH, cellTextLength } from '../text';
import { GraphemeCounter } from './GraphemeCounter';
import { formatMultilineTextPlaceholder, noteMessages, uiMessages } from './messages';
import { syncTextareaHeight } from './textarea';
import { Tooltip } from './Tooltip';

interface CellTextEditorProps {
  readonly grid: GridKind;
  readonly points: readonly Point[];
  readonly initialText: string;
  readonly stale?: boolean;
  readonly onHighlightPoints?: (points: readonly Point[] | null) => void;
  readonly onCommit: (text: string, targetPoints: readonly Point[]) => void;
  readonly onCancel: () => void;
  readonly className?: string;
}

const MAX_TEXTAREA_HEIGHT = 120;

export const CellTextEditor: FC<CellTextEditorProps> = ({
  grid,
  points,
  initialText,
  stale = false,
  onHighlightPoints,
  onCommit,
  onCancel,
  className,
}) => {
  const intl = useIntl();
  const [text, setText] = useState(initialText);
  const [selectedKeys, setSelectedKeys] = useState<ReadonlySet<CellKey> | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const isMulti = points.length > 1;
  const showTargetSelector = isMulti || selectedKeys != null;
  const targetPoints = useMemo(() => {
    if (selectedKeys == null) return points;
    return points.filter((point) => selectedKeys.has(cellKey(point.x, point.y)));
  }, [points, selectedKeys]);

  const graphemeCount = useMemo(() => cellTextLength(text), [text]);
  const overLimit = graphemeCount > MAX_TEXT_GRAPHEMES;
  const canSave = !stale && !overLimit && targetPoints.length > 0;

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (el == null) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  useLayoutEffect(() => {
    syncTextareaHeight(textareaRef.current, MAX_TEXTAREA_HEIGHT);
  }, [text]);

  const togglePoint = (point: Point) => {
    const key = cellKey(point.x, point.y);
    const next = new Set(selectedKeys ?? []);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setSelectedKeys(next);
    const nextTargets = points.filter((p) => next.has(cellKey(p.x, p.y)));
    onHighlightPoints?.(nextTargets.length > 0 ? nextTargets : null);
  };

  const resetSelection = () => {
    setSelectedKeys(null);
    onHighlightPoints?.(points);
  };

  const commit = () => {
    if (!canSave) return;
    onCommit(text, targetPoints);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    commit();
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      event.stopPropagation();
      commit();
    }
  };

  return (
    <form onSubmit={handleSubmit} className={clsx('flex flex-col gap-2 text-sm', className)}>
      <TextArea
        ref={textareaRef}
        rows={2}
        value={text}
        maxLength={MAX_TEXT_INPUT_LENGTH}
        placeholder={formatMultilineTextPlaceholder(intl)}
        aria-label={intl.formatMessage(noteMessages.editNote)}
        aria-invalid={overLimit || undefined}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={handleKeyDown}
        className={clsx(
          'w-full resize-none px-2! py-1.5! text-sm leading-snug',
          overLimit && 'border-state-danger-border!',
        )}
      />
      {showTargetSelector && !stale && (
        <div
          className="flex flex-col gap-1"
          onPointerLeave={(event) => {
            if (event.pointerType !== 'touch') {
              onHighlightPoints?.(targetPoints.length > 0 ? targetPoints : null);
            }
          }}
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-text-muted">{intl.formatMessage(noteMessages.targetCells)}</span>
            {selectedKeys != null && (
              <button
                type="button"
                onClick={resetSelection}
                className="text-text-secondary hover:text-text-primary focus-visible:ring-border-focus cursor-pointer rounded-xs underline-offset-2 outline-none hover:underline focus-visible:ring-2"
              >
                {intl.formatMessage(noteMessages.allCells)} ({points.length})
              </button>
            )}
          </div>
          <div className="flex max-h-24 flex-wrap gap-1 overflow-x-hidden overflow-y-auto overscroll-contain py-0.5">
            {points.map((point) => {
              const key = cellKey(point.x, point.y);
              const selected = selectedKeys?.has(key) ?? false;
              const coord = formatCoordinate(grid, point);
              return (
                <Button
                  key={key}
                  small
                  on={selected}
                  onPointerEnter={(event) => {
                    if (event.pointerType !== 'touch') onHighlightPoints?.([point]);
                  }}
                  onClick={() => togglePoint(point)}
                  className="min-h-0! px-2! py-0.5! text-xs! leading-tight tabular-nums"
                >
                  {coord}
                </Button>
              );
            })}
          </div>
        </div>
      )}
      {stale && (
        <p role="status" className="text-state-danger-text text-xs leading-snug">
          {intl.formatMessage(noteMessages.staleNote)}
        </p>
      )}
      <div className="flex items-center justify-end gap-1">
        <GraphemeCounter count={graphemeCount} className="mr-auto" />
        <Button small type="button" onClick={onCancel}>
          {intl.formatMessage(uiMessages.cancel)}
        </Button>
        <Tooltip
          label={intl.formatMessage(uiMessages.save)}
          shortcut={keyCombo(KEY.mod, KEY.enter)}
          disabled={!canSave}
        >
          <Button small variant="primary" type="submit" disabled={!canSave}>
            {showTargetSelector
              ? intl.formatMessage(
                  { defaultMessage: 'Save {count, plural, one {# cell} other {# cells}}' },
                  { count: targetPoints.length },
                )
              : intl.formatMessage(uiMessages.save)}
          </Button>
        </Tooltip>
      </div>
    </form>
  );
};
