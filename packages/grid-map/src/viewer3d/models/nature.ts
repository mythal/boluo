import * as T from 'three';
import { stone, wood } from '../finishes';
import { animateVertices } from './animateVertices';
import { cylinder, facets, part, ringPoint } from './geometry';

// Rotate each blade, leaf or stalk around its attachment point.
export function hinged(
  g: T.BufferGeometry,
  [x, y]: readonly [number, number],
  angle: number,
  delay = 0,
) {
  const count = g.getAttribute('position').count;
  const hinge = new T.BufferAttribute(new Float32Array(count * 4), 4);
  for (let i = 0; i < count; i++) hinge.setXYZW(i, x, y, angle, delay);
  return g.setAttribute('hinge', hinge);
}

const animateHinges = (pose: string) =>
  animateVertices(
    'vec4 hinge',
    `
    if (time > 0.0) {
      float seed = dot(instanceMatrix[3].xz, vec2(5.3, 8.7));
      float pose;
      ${pose}
      float angle = (1.0 - rest) * hinge.z * pose;
      float c = cos(angle), s = sin(angle);
      vec2 root = hinge.xy;
      transformed.xy = root + mat2(c, s, -s, c) * (position.xy - root);
    }
    `,
  );

export const animateGrass = animateHinges(`
  const float poses[14] = float[14](
    1.0, 1.0, -0.5, 0.0, 0.0, 0.0, 0.0,
    -0.75, -0.75, 0.35, 0.0, 0.0, 0.0, 0.0
  );
  pose = poses[int(mod(frame + floor(seed) - hinge.w, 14.0))];
`);

// A slow lean and return, with all three ears moving together.
export const animateGrain = animateHinges(`
  float speed = 3.4 + 0.8 * fract(seed);
  pose = 0.5 - 0.5 * cos(time * speed);
`);
export const GRAIN_TILT = 0.095;

const LEAF_REST_HEIGHT = 0.36;
const LEAF_FALL_SECONDS = 1.08;
const LEAF_CYCLE_SECONDS = 2.25;

// Batch one folded leaf with each detailed tree.
function leaf(color: string) {
  const g = part(new T.OctahedronGeometry(1), color, (g) =>
    g.scale(0.107, 0.027, 0.064).translate(0, LEAF_REST_HEIGHT, 0),
  );
  const { count } = g.getAttribute('position');
  return g.setAttribute('fallingLeaf', new T.BufferAttribute(new Float32Array(count).fill(1), 1));
}

export const animateLeaves = animateVertices(
  'float fallingLeaf',
  `
  if (fallingLeaf > 0.0) {
    // Start each fall at the canopy, even on the first camera movement.
    float seed = fract(dot(instanceMatrix[3].xz, vec2(0.37, 0.61)));
    float delay = seed * 0.85;
    // Finish only the current fall as the camera settles.
    float t = time + settled * ${LEAF_FALL_SECONDS} - delay;
    float age = mod(t, ${LEAF_CYCLE_SECONDS}) / ${LEAF_FALL_SECONDS};
    if (t <= 0.0 || age < rest || age >= 1.0) {
      transformed = vec3(0.0);
    } else {
      float flutter = 0.95 * sin(age * 10.0);
      float c = cos(flutter), s = sin(flutter);
      transformed.y -= ${LEAF_REST_HEIGHT};
      transformed.xy = mat2(c, s, -s, c) * transformed.xy;
      transformed *= smoothstep(0.0, 0.14, age) * (1.0 - smoothstep(0.78, 1.0, age));
      // Keep the fall on the visible side of the crown despite the tree's random yaw.
      mat4 view = modelViewMatrix * instanceMatrix;
      vec2 right = vec2(view[0].x, view[2].x);
      right /= max(length(right), 0.0001);
      float side = mod(floor(t / ${LEAF_CYCLE_SECONDS}) + floor(seed * 5.0), 2.0) * 2.0 - 1.0;
      transformed += vec3(side * (0.28 + 0.115 * sin(age * 7.0)),
                          0.79 - 0.75 * age, 0.14 + 0.08 * sin(age * 4.0));
      transformed.xz = mat2(right, vec2(-right.y, right.x)) * transformed.xz;
    }
  }
  `,
);

const trunk = (radius: number, height: number) =>
  part(new T.CylinderGeometry(radius * 0.75, radius * 1.25, height, 7), wood.oak, (g) =>
    g.translate(0, height / 2, 0),
  );

const BOUGHS = 7;

function boughs(radius: number, height: number) {
  const rim = Array.from({ length: BOUGHS * 2 }, (_, i) => {
    const isTip = i % 2 === 0;
    const reach = radius * (isTip ? 1 - 0.12 * ((i / 2) % 3) : 0.62);
    return ringPoint(reach, isTip ? 0 : height * 0.2, i / (BOUGHS * 2));
  });
  const top = new T.Vector3(0, height, 0);
  const underside = new T.Vector3(0, height * 0.25, 0);
  return rim.flatMap((point, i) => {
    const next = rim[(i + 1) % rim.length]!;
    return [point, next, top, next, point, underside];
  });
}

export const conifer = () => {
  const needleColor = '#347e63';
  const tier = (color: string, radius: number, height: number, bottom: number, turn: number) =>
    facets(boughs(radius, height), color, (g) => g.rotateY(turn).translate(0, bottom, 0));
  return [
    trunk(0.075, 0.5),
    tier('#23615a', 0.36, 0.4, 0.3, 0),
    tier(needleColor, 0.29, 0.36, 0.54, 0.5),
    tier('#68a56a', 0.21, 0.34, 0.77, 1.1),
    leaf(needleColor),
  ];
};

export const broadleaf = () => {
  const foliage = (color: string, radius: number, x: number, y: number, z: number) =>
    part(new T.IcosahedronGeometry(radius, 1), color, (g) => g.translate(x, y, z));
  const branch = (side: number) =>
    part(new T.CylinderGeometry(0.036, 0.055, 0.35, 6), wood.oak, (g) =>
      g.rotateZ(side * 0.72).translate(-side * 0.11, 0.37, side * 0.04),
    );
  return [
    trunk(0.086, 0.63),
    branch(1),
    branch(-1),
    foliage('#46835a', 0.222, -0.175, 0.61, 0.09),
    foliage('#80ab4c', 0.212, 0.185, 0.665, 0.06),
    foliage('#548948', 0.205, 0.06, 0.7, -0.18),
    foliage('#94b950', 0.255, -0.055, 0.855, -0.005),
    leaf('#bfac35'),
  ];
};

export const rocks = () => {
  const boulder = (color: string, radius: number, x: number, z: number, turn: number) =>
    part(new T.DodecahedronGeometry(radius), color, (g) =>
      g
        .rotateY(turn)
        .scale(1.15, 0.8, 1)
        .translate(x, radius * 0.5, z),
    );
  return [
    boulder(stone.ash, 0.27, -0.06, -0.05, 0.3),
    boulder(stone.slate, 0.16, 0.22, 0.12, 1.1),
    boulder(stone.limestone, 0.1, -0.14, 0.26, 2),
  ];
};

function peak(
  radius: number,
  height: number,
  x: number,
  z: number,
  color: string,
  snowline?: number,
) {
  const summit = new T.Vector3(x + radius * 0.14, height, z - radius * 0.1);
  const foot = Array.from({ length: 10 }, (_, i) =>
    ringPoint(radius * (i % 2 ? 0.76 : 1), 0, i / 10).add(new T.Vector3(x, 0, z)),
  );
  if (snowline == null) {
    const slopes = foot.flatMap((p, i) => [p, foot[(i + 1) % foot.length]!, summit]);
    return [facets(slopes, color)];
  }
  // Split the same ridges at alternating heights for a jagged snow line.
  const snow = foot.map((p, i) => p.clone().lerp(summit, snowline + (i % 2 ? 0.17 : 0)));
  const rock: T.Vector3[] = [],
    cap: T.Vector3[] = [];
  foot.forEach((p, i) => {
    const j = (i + 1) % foot.length;
    rock.push(p, foot[j]!, snow[i]!, snow[i]!, foot[j]!, snow[j]!);
    cap.push(snow[i]!, snow[j]!, summit);
  });
  return [facets(rock, color), facets(cap, '#f2f8ff')];
}

export const mountain = () => [
  ...peak(0.345, 0.91, -0.09, -0.055, '#717c8c'),
  ...peak(0.23, 0.56, 0.19, 0.1, '#919ba5'),
];

export const snowyMountain = () => [
  ...peak(0.38, 1.08, -0.08, -0.055, '#485e7a', 0.27),
  ...peak(0.245, 0.68, 0.19, 0.115, '#617b94', 0.36),
];

export const hole = () => {
  const profile = [
    new T.Vector2(0.435, 0),
    new T.Vector2(0.397, 0.065),
    new T.Vector2(0.33, 0.08),
    new T.Vector2(0.29, 0.008),
  ];
  return [
    part(
      new T.LatheGeometry(profile, 14),
      (y) => new T.Color(y < 0.02 ? stone.shadow : stone.ash),
      (g) => g.scale(1, 1, 0.82),
    ),
    part(new T.CircleGeometry(0.3, 14), '#151320', (g) =>
      g
        .rotateX(-Math.PI / 2)
        .scale(1, 1, 0.82)
        .translate(0, 0.009, 0),
    ),
  ];
};

export function mushroom(spotted: boolean) {
  const cream = '#ffedcf';
  const stem = part(new T.CylinderGeometry(0.087, 0.137, 0.39, 9), cream, (g) =>
    g.translate(0, 0.195, 0),
  );
  const cap = part(
    new T.SphereGeometry(0.36, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2),
    spotted ? '#db382b' : '#a66b40',
    (g) => g.scale(1, 0.83, 1).translate(0, 0.36, 0),
  );
  const underside = part(new T.CylinderGeometry(0.36, 0.26, 0.047, 12), cream, (g) =>
    g.translate(0, 0.337, 0),
  );
  const parts = [stem, cap, underside];
  if (spotted) {
    // Rotate the spots on the sphere before flattening the cap.
    for (let i = 0; i < 7; i++) {
      parts.push(
        part(new T.SphereGeometry(i % 2 ? 0.052 : 0.067, 8, 4), cream, (g) =>
          g
            .scale(1, 0.38, 1)
            .translate(0, 0.353, 0)
            .rotateX(i === 0 ? 0 : i % 2 ? 0.72 : 1.05)
            .rotateY((i * Math.PI) / 3)
            .scale(1, 0.83, 1)
            .translate(0, 0.36, 0),
        ),
      );
    }
  }
  return parts;
}

export const grass = () => {
  const blade = (i: number) => {
    const angle = i * 2.4;
    const distance = 0.03 + 0.026 * i;
    const height = 0.4 - 0.04 * (i % 4);
    const x = Math.sin(angle) * distance;
    const geometry = part(
      new T.ConeGeometry(0.079, height, 3, 1, true),
      i % 2 ? '#46835a' : '#94b950',
      (g) =>
        g
          .translate(0, height / 2, 0)
          .rotateX(0.2 + 0.04 * i)
          .rotateY(angle)
          .translate(x, 0, Math.cos(angle) * distance),
    );
    return hinged(geometry, [x, 0], 0.42 - 0.025 * i, i % 3);
  };
  return Array.from({ length: 8 }, (_, i) => blade(i));
};

export const grain = () => {
  const stalk = (x: number, z: number, height: number, tilt: number) => {
    const parts = [
      part(new T.CylinderGeometry(0.017, 0.025, height, 5), '#ad9030', (g) =>
        g.translate(0, height / 2, 0),
      ),
      ...Array.from({ length: 6 }, (_, i) => {
        const side = i % 2 ? 1 : -1;
        return part(new T.OctahedronGeometry(0.062), i % 2 ? '#ffcd43' : '#e9a226', (g) =>
          g
            .scale(1, 1.65, 0.86)
            .rotateZ(-side * 0.58)
            .translate(side * 0.042, height - 0.25 + i * 0.05, 0),
        );
      }),
      part(new T.OctahedronGeometry(0.068), '#92a039', (g) =>
        g.scale(0.62, 3.3, 1).rotateZ(-0.65).translate(0.125, 0.28, 0),
      ),
    ];
    return parts.map((g) => hinged(g.rotateZ(tilt).translate(x, 0, z), [x, 0], GRAIN_TILT));
  };
  return [
    ...stalk(-0.13, 0.05, 0.7, 0.21),
    ...stalk(0, -0.12, 0.91, 0.02),
    ...stalk(0.12, 0.09, 0.65, -0.23),
  ];
};

// A folded blade with a raised central ridge and a curled tip.
export const herb = () => {
  const rim = [
    new T.Vector3(0, 0, 0),
    new T.Vector3(0.72, 0.38, 0),
    new T.Vector3(1, 0.62, 0.03),
    new T.Vector3(0, 1, 0.18),
    new T.Vector3(-1, 0.62, 0.03),
    new T.Vector3(-0.72, 0.38, 0),
  ];
  const ridge = new T.Vector3(0, 0.58, -0.11);
  const underside = new T.Vector3(0, 0.58, 0.04);
  const points = rim.flatMap((a, i) => {
    const b = rim[(i + 1) % rim.length]!;
    return [a, b, underside, b, a, ridge];
  });
  const colors = ['#288365', '#389458', '#4da347', '#80bd43', '#b0d752'];
  const stem = cylinder('#63913c', [0.018, 0.037, 0.54], 0, 6);
  const leaves = Array.from({ length: 9 }, (_, i) => {
    const tier = Math.floor(i / 2);
    const height = 0.14 + i * 0.05;
    const leaf = facets(points, colors[tier]!, (g) =>
      g
        .scale(0.127 - tier * 0.011, 0.4 - tier * 0.036, 0.28)
        .rotateX(1.29 - tier * 0.215)
        .rotateY(i * 2.4)
        .translate(0, height, 0),
    );
    return hinged(leaf, [0, height], 0.19 + tier * 0.035, tier < 2 ? 1 : 0);
  });
  return [stem, ...leaves];
};

export const logs = () => {
  const log = (radius: number, length: number, yaw: number, pitch = 0) => {
    const layer = (r: number, extra: number, color: string) =>
      part(new T.CylinderGeometry(r, r, length + extra, 9), color, (g) =>
        g.rotateX(Math.PI / 2 + pitch).rotateY(yaw),
      );
    return [
      layer(radius, 0, wood.walnut),
      layer(radius * 0.78, 0.008, '#f3be78'),
      layer(radius * 0.4, 0.012, wood.honey),
    ];
  };
  return [
    ...log(0.142, 0.79, -0.12).map((g) => g.translate(-0.18, 0.142, 0.05)),
    ...log(0.118, 0.69, 0.15).map((g) => g.translate(0.18, 0.118, -0.07)),
    ...log(0.103, 0.71, 0.46, 0.11).map((g) => g.translate(-0.015, 0.337, 0.025)),
  ];
};
