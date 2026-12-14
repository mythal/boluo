import clsx from 'clsx';
import { type FC } from 'react';

export const PING_EMOJIS = ['👆', '👀', '👍', '✋', '⏳', '🎲', '✨'] as const;

export type PingEmoji = (typeof PING_EMOJIS)[number];

export const DEFAULT_PING_EMOJI: PingEmoji = '👆';

const STROKE = '#18181b';
const HAND_FILL = '#ffd13b';
const HAND_SHADE = '#f4b41a';

export interface PingIconProps {
  emoji: string;
  animate?: 'none' | 'hover' | 'active';
  className?: string;
}

export const PingIcon: FC<PingIconProps> = ({ emoji, animate = 'none', className }) => {
  const svgClass = clsx('PingIcon inline-block shrink-0 overflow-visible select-none', className);
  const animateAttr = animate === 'none' ? undefined : animate;

  switch (emoji) {
    case '👀':
      return (
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          data-ping-animate={animateAttr}
          className={svgClass}
        >
          <ellipse cx="7.6" cy="12" rx="4.5" ry="5.6" fill="#ffffff" />
          <path d="M3.6 14.2 A4.5 5.6 0 0 0 11.6 14.2 A4.8 4.0 0 0 1 3.6 14.2 Z" fill="#e2e8f0" />
          <ellipse
            cx="7.6"
            cy="12"
            rx="4.5"
            ry="5.6"
            fill="none"
            stroke={STROKE}
            strokeWidth="1.8"
          />
          <ellipse cx="16.4" cy="12" rx="4.5" ry="5.6" fill="#ffffff" />
          <path d="M12.4 14.2 A4.5 5.6 0 0 0 20.4 14.2 A4.8 4.0 0 0 1 12.4 14.2 Z" fill="#e2e8f0" />
          <ellipse
            cx="16.4"
            cy="12"
            rx="4.5"
            ry="5.6"
            fill="none"
            stroke={STROKE}
            strokeWidth="1.8"
          />
          <g className="ping-motion-eyes">
            <circle cx="6.5" cy="12.2" r="2.3" fill={STROKE} />
            <circle cx="5.7" cy="11.2" r="0.85" fill="#ffffff" />
            <circle cx="15.3" cy="12.2" r="2.3" fill={STROKE} />
            <circle cx="14.5" cy="11.2" r="0.85" fill="#ffffff" />
          </g>
        </svg>
      );

    case '⏳':
      return (
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          data-ping-animate={animateAttr}
          className={svgClass}
        >
          <g className="ping-motion-center ping-motion-flip">
            <path
              d="M5.6 3.4 H18.4 V6.2 c0 2.8-2.2 4.5-4.8 5.8 c2.6 1.3 4.8 3.0 4.8 5.8 V20.6 H5.6 V17.8 c0-2.8 2.2-4.5 4.8-5.8 C7.8 10.7 5.6 9.0 5.6 6.2 Z"
              fill="#e0f2fe"
            />
            <path
              d="M6.6 8.2 H17.4 c-0.8 1.6-2.4 2.7-5.4 3.8 c-3.0-1.1-4.6-2.2-5.4-3.8 Z"
              fill="#fbbf24"
            />
            <path
              d="M6.0 20.6 H18.0 V18.2 c0-2.1-2.2-3.6-6.0-4.4 c-3.8 0.8-6.0 2.3-6.0 4.4 Z"
              fill="#f59e0b"
            />
            <path
              d="M5.6 3.4 V6.2 c0 2.8 2.2 4.5 4.8 5.8 c-2.6 1.3-4.8 3.0-4.8 5.8 V20.6 M18.4 3.4 V6.2 c0 2.8-2.2 4.5-4.8 5.8 c2.6 1.3 4.8 3.0 4.8 5.8 V20.6"
              fill="none"
              stroke={STROKE}
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <path
              d="M4.2 3.4 H19.8 M4.2 20.6 H19.8"
              fill="none"
              stroke={STROKE}
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </g>
        </svg>
      );

    case '👍':
      return (
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          data-ping-animate={animateAttr}
          className={svgClass}
        >
          <g className="ping-motion-thumbs">
            <path
              d="M5.0 10.5 h2.4 l2.4-6.0 a1.8 1.8 0 0 1 3.3 1.0 l-0.8 4.2 h5.3 a1.9 1.9 0 0 1 1.9 2.2 l-1.1 6.7 a2.8 2.8 0 0 1 -2.8 2.3 H7.2 a2.2 2.2 0 0 1 -2.2-2.2 Z"
              fill={HAND_FILL}
              stroke={STROKE}
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M15.2 13.4 h3.6 M14.8 16.9 h3.3"
              fill="none"
              stroke={STROKE}
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </g>
        </svg>
      );

    case '✋':
      return (
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          data-ping-animate={animateAttr}
          className={svgClass}
        >
          <g className="ping-motion-wave">
            <path
              d="M6.8 13.0 V5.2 a1.55 1.55 0 0 1 3.1 0 V4.2 a1.55 1.55 0 0 1 3.1 0 v1.0 a1.55 1.55 0 0 1 3.1 0 v2.2 a1.5 1.5 0 0 1 3.0 0 v7.2 c0 3.7-2.6 6.6-6.3 6.6 h-1.3 c-2.5 0-4.4-1.2-5.7-3.4 l-2.3-4.1 a1.55 1.55 0 0 1 2.7-1.5 L6.8 13.0 Z"
              fill={HAND_FILL}
              stroke={STROKE}
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M9.9 5.6 v5.8 M13.0 5.6 v5.8 M16.1 7.8 v4.2"
              fill="none"
              stroke={STROKE}
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </g>
        </svg>
      );

    case '🎲':
      return (
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          data-ping-animate={animateAttr}
          className={svgClass}
        >
          <g className="ping-motion-center ping-motion-roll">
            <polygon
              points="12,2.5 20.2,7.25 20.2,16.75 12,21.5 3.8,16.75 3.8,7.25"
              fill="#3b82f6"
            />
            <polygon points="12,2.5 3.8,7.25 3.8,16.75 6.6,15.8 12,6.2" fill="#60a5fa" />
            <polygon points="3.8,16.75 6.6,15.8 17.4,15.8 20.2,16.75 12,21.5" fill="#2563eb" />
            <polygon points="12,6.2 6.6,15.8 17.4,15.8" fill="#bfdbfe" />
            <path
              d="M12 6.2 L6.6 15.8 L17.4 15.8 Z M12 2.5 L12 6.2 M3.8 16.75 L6.6 15.8 M20.2 16.75 L17.4 15.8"
              fill="none"
              stroke={STROKE}
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polygon
              points="12,2.5 20.2,7.25 20.2,16.75 12,21.5 3.8,16.75 3.8,7.25"
              fill="none"
              stroke={STROKE}
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </g>
        </svg>
      );

    case '✨':
      return (
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          data-ping-animate={animateAttr}
          className={svgClass}
        >
          <path
            className="ping-motion-star"
            d="M9.8 6.2 Q11.2 12.0 17.0 13.4 Q11.2 14.8 9.8 20.6 Q8.4 14.8 2.6 13.4 Q8.4 12.0 9.8 6.2 Z"
            fill={HAND_FILL}
            stroke={STROKE}
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path
            className="ping-motion-star ping-motion-star-2"
            d="M17.8 2.4 Q18.6 5.4 21.6 6.2 Q18.6 7.0 17.8 10.0 Q17.0 7.0 14.0 6.2 Q17.0 5.4 17.8 2.4 Z"
            fill={HAND_SHADE}
            stroke={STROKE}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path
            className="ping-motion-star ping-motion-star-3"
            d="M18.6 15.4 Q19.15 17.45 21.2 18.0 Q19.15 18.55 18.6 20.6 Q18.05 18.55 16.0 18.0 Q18.05 17.45 18.6 15.4 Z"
            fill="#ffe566"
            stroke={STROKE}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      );

    case '👆':
    default:
      return (
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          data-ping-animate={animateAttr}
          className={svgClass}
        >
          <g className="ping-motion-point">
            <path
              d="M6.4 14.2 V4.2 a1.8 1.8 0 0 1 3.6 0 v5.6 a1.55 1.55 0 0 1 3.1 0.3 v0.6 a1.5 1.5 0 0 1 3.0 0.5 v0.6 a1.4 1.4 0 0 1 2.8 0.8 v2.8 c0 3.6-2.4 6.1-6.0 6.1 H10.2 c-2.2 0-4.0-1.2-5.0-3.1 l-1.5-2.7 a1.55 1.55 0 0 1 2.7-1.5 Z"
              fill={HAND_FILL}
              stroke={STROKE}
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M10.0 9.8 v2.8 M13.1 10.7 v2.3 M16.1 11.8 v1.9"
              fill="none"
              stroke={STROKE}
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </g>
        </svg>
      );
  }
};
