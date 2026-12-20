import * as T from 'three';
import { brass, wood } from '../finishes';
import { animateVertices } from './animateVertices';
import { moveVertices, part, type ColorAt } from './geometry';

// These take the place of a weight in the `flicker` attribute.
const SPARK = -1;
const ESCAPING_TONGUE = -2;
const TONGUE_REST_HEIGHT = 0.3;

// Give each tongue its own phase and keep the base pinned.
function flicker(g: T.BufferGeometry, phase: number, weight: (y: number) => number) {
  const positions = g.getAttribute('position');
  const motion = new T.BufferAttribute(new Float32Array(positions.count * 2), 2);
  for (let i = 0; i < positions.count; i++) {
    motion.setXY(i, weight(positions.getY(i)), phase);
  }
  return g.setAttribute('flicker', motion);
}

export const animateFlames = animateVertices(
  'vec2 flicker',
  `
  float weight = flicker.x;
  float seed = dot(instanceMatrix[3].xz, vec2(2.3, 4.1));
  float phase = flicker.y + seed;
  float strength = smoothstep(0.0, 0.08, time) * (1.0 - rest);
  if (weight == ${ESCAPING_TONGUE}.0) {
    // Two unevenly spaced bursts. Stretch from the flank, break free, then shrink.
    float beat = mod(frame + floor(seed), 21.0);
    float age = beat < 13.0 ? beat : beat - 13.0;
    float side = beat < 13.0 ? 1.0 : -1.0;
    if (frame > 0.0 && age < 4.0) {
      const vec4 sizes = vec4(0.65, 1.0, 0.76, 0.36);
      transformed.y -= ${TONGUE_REST_HEIGHT};
      transformed.xz *= side;
      transformed *= sizes[int(age)] * (1.0 - rest);
      transformed += vec3(side * (0.19 + 0.05 * age), 0.39 + 0.31 * age, 0.08);
    } else {
      transformed = vec3(0.0);
    }
  } else if (weight == ${SPARK}.0) {
    // Stagger the arcs so the embers never all fall back together.
    float arc = 8.0 * time + phase;
    transformed += strength * vec3(0.15 * cos(arc), 0.10 + 0.23 * sin(arc),
                                  0.12 * sin(arc + 0.8));
  } else {
    // A gust bends the silhouette while individual tongues dance against it.
    float gust = 9.0 * time + seed;
    float sway = 0.24 * sin(gust) + 0.12 * sin(15.0 * time + phase);
    float surge = 0.08 + 0.29 * sin(13.0 * time + phase);
    float twist = 0.21 * cos(gust) + 0.09 * sin(17.0 * time + phase);
    transformed += strength * weight * vec3(sway, surge, twist);
  }
  `,
);

// Curve the taper twice so each tip hooks back over the rounded base.
// The gold inner tongues are repeated around the base to read from any angle.
export function flame(height: number, radius: number, offset: number, angle: number, core = false) {
  const profile = [
    [0, 0],
    [0.65, 0.025],
    [1, 0.18],
    [0.94, 0.36],
    [0.64, 0.54],
    [0.36, 0.7],
    [0.17, 0.86],
    [0, 1],
  ] as const;
  const outline = profile.map(([r, y]) => new T.Vector2(radius * r, height * y));
  const base = new T.Color(core ? '#fff9b0' : '#ffb009');
  const middle = new T.Color(core ? '#ffdc28' : '#ff580c');
  const tip = new T.Color(core ? '#ff9c00' : '#e7300b');
  const gradient: ColorAt = (y, face) => {
    const rise = y / height;
    const color =
      rise < 0.5 ? base.clone().lerp(middle, rise * 2) : middle.clone().lerp(tip, rise * 2 - 1);
    return color.multiplyScalar(0.88 + 0.09 * (face % 3));
  };
  return flicker(
    part(new T.LatheGeometry(outline, 7), gradient, (g) => {
      moveVertices(g, (v) => {
        const rise = v.y / height;
        v.x += height * (0.14 * rise * rise - 0.09 * Math.sin(2 * Math.PI * (1 - rise)) * rise);
        v.z += offset * (0.55 + 0.65 * Math.sin(Math.PI * rise * 0.8));
      });
      g.rotateY(angle);
    }),
    angle,
    (y) => (y * y) / height,
  );
}

const spark = (x: number, y: number, z: number, radius: number, tilt: number, phase: number) =>
  flicker(
    part(new T.OctahedronGeometry(radius), y < 1 ? '#ffac19' : '#ff7015', (g) =>
      g.scale(1, 1.75, 1).rotateZ(tilt).translate(x, y, z),
    ),
    phase,
    () => SPARK,
  );

// Store the resting mesh inside the fire so it doesn't enlarge the pick target.
const escapingTongue = () =>
  flicker(
    part(
      new T.OctahedronGeometry(0.12),
      (y) => new T.Color(y > 0 ? '#ff370c' : '#ffb009'),
      (g) => {
        moveVertices(g, (v) => {
          if (v.y > 0) v.set(0.13, 0.4, -0.04);
          if (v.y < 0) v.set(-0.07, -0.17, 0);
        });
      },
    ).translate(0, TONGUE_REST_HEIGHT, 0),
    0,
    () => ESCAPING_TONGUE,
  );

export const fire = () => [
  escapingTongue(),
  flame(0.97, 0.25, 0, 0.4),
  ...[0.54, 0.69, 0.48, 0.62].map((height, i) => flame(height, 0.155, 0.19, (i * Math.PI) / 2)),
  ...[0.44, 0.34, 0.47, 0.38].map((height, i) =>
    flame(height, 0.13, 0.235, ((i + 0.5) * Math.PI) / 2, true),
  ),
  spark(-0.23, 0.84, 0.09, 0.046, -0.32, 0),
  spark(0.24, 0.95, 0.17, 0.034, 0.21, (2 * Math.PI) / 3),
  spark(0.03, 1.14, -0.12, 0.029, -0.4, (4 * Math.PI) / 3),
];

export const candle = () => [
  part(new T.CylinderGeometry(0.255, 0.2, 0.065, 12), brass, (g) => g.translate(0, 0.0325, 0)),
  part(new T.CylinderGeometry(0.137, 0.15, 0.51, 12), '#ffedbf', (g) => g.translate(0, 0.32, 0)),
  ...[0.26, 1.1, 3.8, 5.5].map((angle, i) => {
    const length = i % 2 ? 0.08 : 0.16;
    return part(new T.SphereGeometry(0.028, 6, 4), '#fff6d9', (g) =>
      g
        .scale(1, length / 0.056, 1)
        .translate(0, 0.575 - length / 2, 0.135)
        .rotateY(angle),
    );
  }),
  part(new T.CylinderGeometry(0.015, 0.018, 0.1, 5), wood.shadow, (g) => g.translate(0, 0.62, 0)),
  flame(0.31, 0.092, 0, 0.4).translate(0, 0.63, 0),
];
