import clsx from 'clsx';
import { type FC, useRef } from 'react';
import { type Countdown, countdownKey, useCountdownAnimation } from './hooks/useCountdownAnimation';

type Props =
  | {
      className?: string;
      progress: number;
      countdown?: undefined;
    }
  | {
      className?: string;
      progress?: undefined;
      countdown: Countdown;
    };

const RADIUS = 8;
const VIEWBOX_SIZE = 20;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const CountdownCircleArc: FC<{ countdown: Countdown }> = ({ countdown }) => {
  const circleRef = useRef<SVGCircleElement>(null);
  useCountdownAnimation(circleRef, countdown);

  return (
    <circle
      ref={circleRef}
      cx={VIEWBOX_SIZE / 2}
      cy={VIEWBOX_SIZE / 2}
      r={RADIUS}
      pathLength={1}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeDasharray={1}
      className="animate-circle-countdown"
      transform={`rotate(-90 ${VIEWBOX_SIZE / 2} ${VIEWBOX_SIZE / 2})`}
    />
  );
};

export const CircleIndicator: FC<Props> = ({ className, progress, countdown }) => {
  const clamped = progress == null ? 0 : Math.max(0, Math.min(1, progress));
  return (
    <svg
      className={clsx('CircleIndicator', className)}
      viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`}
      role="presentation"
      aria-hidden="true"
    >
      <circle
        cx={VIEWBOX_SIZE / 2}
        cy={VIEWBOX_SIZE / 2}
        r={RADIUS}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        opacity={0.2}
      />
      {countdown != null && countdown.durationMs > 0 ? (
        <CountdownCircleArc key={countdownKey(countdown)} countdown={countdown} />
      ) : (
        <circle
          cx={VIEWBOX_SIZE / 2}
          cy={VIEWBOX_SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.25"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * (1 - clamped)}
          transform={`rotate(-90 ${VIEWBOX_SIZE / 2} ${VIEWBOX_SIZE / 2})`}
        />
      )}
    </svg>
  );
};
CircleIndicator.displayName = 'CircleIndicator';
