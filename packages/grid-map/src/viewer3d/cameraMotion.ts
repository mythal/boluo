import * as T from 'three';

// Hold each pose for five frames at 60 Hz without stepping the camera clock.
export const POSE_FPS = 12;
export const poseTime = (seconds: number) => Math.round(seconds * POSE_FPS) / POSE_FPS;

const SETTLE_STEPS = 4;
const SETTLE_SECONDS = SETTLE_STEPS / POSE_FPS;
const restPose = (rest: number) => Math.round(rest * SETTLE_STEPS) / SETTLE_STEPS;

// Measure orbit, pan and zoom separately so a long orbit radius does not
// amplify tiny turns. Idle redraws and captures keep the last rendered pose.
export function cameraMotionClock() {
  const previousTarget = new T.Vector3();
  const rotation = new T.Quaternion();
  let zoom = 0;
  let rate = 0;
  let time = 0;
  let rest = 0;
  let settledBefore = 0;
  return {
    get time() {
      return time;
    },
    get rest() {
      return restPose(rest);
    },
    /** Unlike `rest`, never goes back when a new drag interrupts settling. */
    get settled() {
      return settledBefore + restPose(rest);
    },
    get settling() {
      return rest > 0;
    },
    update(camera: T.OrthographicCamera, target: T.Vector3, moving: boolean, dt: number) {
      let speed = 0;
      if (moving && zoom && dt > 0) {
        // Full speed at 0.6 radians/s, 180 px/s or ~50% zoom per second.
        const travel = Math.max(
          rotation.angleTo(camera.quaternion) / 0.6,
          (target.distanceTo(previousTarget) * camera.zoom) / 180,
          Math.abs(Math.log(camera.zoom / zoom)) / 0.4,
        );
        speed = Math.min(1, travel / dt);
      }
      // Ignore the subpixel tail of the camera's damping. Hold the last pose
      // while easing its displacement to zero, without playing it backwards.
      if (speed > 0.025) {
        const previous = restPose(rest);
        rest = Math.max(0, rest - dt / SETTLE_SECONDS);
        settledBefore += previous - restPose(rest);
        rate = T.MathUtils.damp(rate, speed, 18, dt);
        time += Math.min(dt, 0.05) * rate;
      } else if (time > 0) {
        rate = 0;
        rest += dt / SETTLE_SECONDS;
        if (rest >= 1) {
          settledBefore = 0;
          time = 0;
          rest = 0;
        }
      }
      zoom = camera.zoom;
      rotation.copy(camera.quaternion);
      previousTarget.copy(target);
    },
  };
}
