import type { FrameView } from './standing';

type Target = 0 | 1;

export interface Spring {
  readonly upright: number;
  readonly velocity: number;
  readonly target: Target;
  /** Seconds left before following the target, so that groups start one after another. */
  readonly wait: number;
}

export interface StandingPose {
  /** Passes 0 and 1 briefly as the spring overshoots. */
  readonly upright: number;
  /** Above 1 while falling and below 1 while rising, as if the model kept its volume. */
  readonly width: number;
}

export const STANDING_GROUPS = 6;
const GROUP_DELAY_SECONDS = 0.03;
const FREQUENCY = 22;
const RISING_DAMPING = 0.5;
const FALLING_DAMPING = 0.65;
const STRETCH = 0.3;
const MAX_STEP_SECONDS = 1 / 120;

const isResting = ({ upright, velocity, target }: Spring) => upright === target && velocity === 0;

function stepSpring(spring: Spring, seconds: number): Spring {
  const wait = Math.max(0, spring.wait - seconds);
  const followed = wait > 0 ? 1 - spring.target : spring.target;
  const damping = followed === 1 ? RISING_DAMPING : FALLING_DAMPING;
  const steps = Math.max(1, Math.ceil(seconds / MAX_STEP_SECONDS));
  const dt = seconds / steps;
  let { upright, velocity } = spring;
  for (let i = 0; i < steps; i++) {
    const pull = FREQUENCY * (followed - upright) - 2 * damping * velocity;
    velocity += FREQUENCY * pull * dt;
    upright += velocity * dt;
  }
  const settled = Math.abs(upright - followed) < 0.004 && Math.abs(velocity) < 0.1;
  return settled
    ? { ...spring, upright: followed, velocity: 0, wait }
    : { ...spring, upright, velocity, wait };
}

function retarget(spring: Spring, target: Target, group: number): Spring {
  if (spring.target === target) return spring;
  // A spring that never left its old target has nothing to wait for.
  return { ...spring, target, wait: spring.wait > 0 ? 0 : group * GROUP_DELAY_SECONDS };
}

const poseOf = ({ upright, velocity }: Spring): StandingPose => ({
  upright,
  width: 1 - (STRETCH * velocity) / FREQUENCY,
});

/** Groups of models share a spring, so a large map has as few to simulate as a small one. */
export function springStanding(initialUpright: number, previous?: readonly Spring[]) {
  let springs: readonly Spring[] =
    previous ??
    Array.from({ length: STANDING_GROUPS }, () => ({
      upright: initialUpright,
      velocity: 0,
      target: initialUpright < 0.5 ? 0 : 1,
      wait: 0,
    }));
  let poses = springs.map(poseOf);
  const isMoving = () => !springs.every(isResting);

  return {
    isMoving,
    springs: () => springs,
    poses: (): readonly StandingPose[] => poses,
    /** Returns whether the poses changed. */
    advance(target: Target, { dt, instant }: Pick<FrameView, 'dt' | 'instant'>): boolean {
      if (!isMoving() && springs.every((spring) => spring.target === target)) return false;
      springs = springs.map((spring, group) =>
        instant
          ? { upright: target, velocity: 0, target, wait: 0 }
          : stepSpring(retarget(spring, target, group), dt),
      );
      poses = springs.map(poseOf);
      return true;
    },
  };
}
