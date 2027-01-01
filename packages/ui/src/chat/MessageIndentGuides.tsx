import clsx from 'clsx';
import { type CSSProperties, type FC } from 'react';
import { computeIndentGuides } from './indentGuides';

export {
  clampMessageIndent,
  computeIndentGuides,
  MAX_MESSAGE_INDENT,
  type IndentGuideSegment,
} from './indentGuides';

interface Props {
  indent: number;
  prevIndent?: number | null;
  nextIndent?: number | null;
  coversRowBorders?: boolean;
}

export const MessageIndentGuides: FC<Props> = ({
  indent,
  prevIndent = null,
  nextIndent = null,
  coversRowBorders = false,
}) => {
  const segments = computeIndentGuides(indent, prevIndent, nextIndent);
  if (segments.length === 0) return null;

  return (
    <div aria-hidden="true" className="MessageIndentGuides pointer-events-none absolute inset-0">
      {segments.map(({ level, isInner, connectTop, connectBottom }) => (
        <div
          key={level}
          data-guide-level={level}
          data-guide-inner={isInner || undefined}
          data-guide-end={!connectBottom || undefined}
          style={{ '--guide-level': level } as CSSProperties}
          className={clsx(
            'left-message-indent-guide absolute border-l',
            isInner ? 'border-message-indent-guide' : 'border-message-indent-guide-outer',
            connectTop
              ? coversRowBorders
                ? '-top-px'
                : 'top-0'
              : coversRowBorders
                ? 'top-1'
                : 'top-1.5',
            connectBottom
              ? [coversRowBorders ? '-bottom-px' : 'bottom-0', 'w-0']
              : [coversRowBorders ? 'bottom-1' : 'bottom-1.5', 'w-[5px] rounded-bl-[3px] border-b'],
          )}
        />
      ))}
    </div>
  );
};
