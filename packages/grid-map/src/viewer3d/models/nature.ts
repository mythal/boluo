import * as T from 'three';
import { stone, wood } from '../finishes';
import { facets, part, ringPoint } from './geometry';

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
  const tier = (color: string, radius: number, height: number, bottom: number, turn: number) =>
    facets(boughs(radius, height), color, (g) => g.rotateY(turn).translate(0, bottom, 0));
  return [
    trunk(0.075, 0.5),
    tier('#23615a', 0.36, 0.4, 0.3, 0),
    tier('#347e63', 0.29, 0.36, 0.54, 0.5),
    tier('#68a56a', 0.21, 0.34, 0.77, 1.1),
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

function peak(radius: number, height: number, x: number, z: number, color: string) {
  const summit = new T.Vector3(x + radius * 0.14, height, z - radius * 0.1);
  const foot = Array.from({ length: 10 }, (_, i) =>
    ringPoint(radius * (i % 2 ? 0.76 : 1), 0, i / 10).add(new T.Vector3(x, 0, z)),
  );
  // Split the same ridges at alternating heights for a jagged snow line.
  const snow = foot.map((p, i) => p.clone().lerp(summit, i % 2 ? 0.74 : 0.57));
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
    return part(new T.ConeGeometry(0.079, height, 3, 1, true), i % 2 ? '#46835a' : '#94b950', (g) =>
      g
        .translate(0, height / 2, 0)
        .rotateX(0.2 + 0.04 * i)
        .rotateY(angle)
        .translate(Math.sin(angle) * distance, 0, Math.cos(angle) * distance),
    );
  };
  return Array.from({ length: 8 }, (_, i) => blade(i));
};
