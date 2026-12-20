const TURN_SECONDS = 0.22;
const HOP_HEIGHT = 0.14;

export interface TurnPose {
  readonly yaw: number;
  readonly lift: number;
}

/** Hops from one facing to the next. A turn interrupted by another continues from its pose. */
export function hopTurn(initialYaw: number) {
  let target = initialYaw;
  let start: TurnPose = { yaw: initialYaw, lift: 0 };
  let pose = start;
  let progress = 1;

  return {
    target: () => target,
    isTurning: () => progress < 1,
    advance(nextTarget: number, seconds: number): TurnPose {
      if (nextTarget !== target) {
        target = nextTarget;
        start = pose;
        progress = 0;
      }
      if (progress === 1) return pose;
      progress = Math.min(1, progress + seconds / TURN_SECONDS);
      if (progress === 1) return (pose = { yaw: target, lift: 0 });
      const eased = progress * progress * (3 - 2 * progress);
      pose = {
        yaw: start.yaw + (target - start.yaw) * eased,
        lift: start.lift * (1 - progress) + HOP_HEIGHT * Math.sin(Math.PI * progress),
      };
      return pose;
    },
  };
}
