import clsx from 'clsx';
import type { CSSProperties } from 'react';

interface Props {
  atBound: boolean;
  style?: CSSProperties;
  className?: string;
}

export const ResizePreviewOutline = ({ atBound, style, className }: Props) => (
  <div
    aria-hidden
    style={style}
    className={clsx(
      'z-overlay pointer-events-none border-2 border-dashed transition-colors duration-100',
      atBound
        ? 'border-state-warning-text bg-state-warning-text/8'
        : 'border-brand-strong bg-brand-strong/8',
      className,
    )}
  />
);
