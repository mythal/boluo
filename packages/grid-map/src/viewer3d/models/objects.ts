import * as T from 'three';
import { brass, wood } from '../finishes';
import { DEFAULT_CAMERA_OFFSET } from '../projection';
import { box, cylinder, facets, moveVertices, part, ringPoint } from './geometry';

export const key = () =>
  [
    part(new T.TorusGeometry(0.145, 0.047, 6, 12), brass, (g) =>
      g.rotateX(Math.PI / 2).translate(-0.245, 0.048, 0),
    ),
    box(brass, [0.56, 0.086, 0.083], [0.15, 0.005, 0]),
    box('#ca8829', [0.07, 0.104, 0.14], [-0.02, 0, 0]),
    box(brass, [0.085, 0.086, 0.16], [0.365, 0.005, 0.1]),
    box(brass, [0.075, 0.086, 0.11], [0.205, 0.005, 0.075]),
  ].map((g) => g.rotateX(0.42).rotateY(0.98).translate(0, 0.34, 0));

export function diamond() {
  const point = new T.Vector3();
  const table = new T.Vector3(0, 0.63, 0);
  const top: T.Vector3[] = [],
    light: T.Vector3[] = [],
    dark: T.Vector3[] = [];
  const pavilion: T.Vector3[] = [],
    reflection: T.Vector3[] = [];
  for (let i = 0; i < 8; i++) {
    const a = ringPoint(0.35, 0.48, i / 8),
      b = ringPoint(0.35, 0.48, (i + 1) / 8);
    const c = ringPoint(0.205, 0.63, (i + 0.5) / 8),
      d = ringPoint(0.205, 0.63, (i + 1.5) / 8);
    top.push(c, d, table);
    light.push(b, d, c);
    dark.push(a, b, c);
    (i % 2 ? pavilion : reflection).push(b, a, point);
  }
  return [
    facets(top, '#b4f4ff'),
    facets(light, '#81e6ff'),
    facets(dark, '#2dbafb'),
    facets(pavilion, '#1662ca'),
    facets(reflection, '#258ff0'),
  ];
}

export const parcel = () => [
  box(wood.walnut, [0.62, 0.49, 0.54], [0, 0, 0]),
  box(wood.honey, [0.59, 0.5, 0.552], [0, 0, 0]),
  ...[-0.19, 0.19].map((x) => box(wood.walnut, [0.054, 0.515, 0.59], [x, 0, 0])),
  box(wood.shadow, [0.12, 0.12, 0.6], [0, 0.29, 0]),
  box(brass, [0.065, 0.07, 0.61], [0, 0.31, 0]),
];

const SACK_MOUTH = 0.42;
const SLUMP_ANGLE = Math.atan2(DEFAULT_CAMERA_OFFSET.x, DEFAULT_CAMERA_OFFSET.z);
const SACK_CREASES = [
  { angle: -1.1, depth: 0.16 },
  { angle: 0.75, depth: 0.1 },
  { angle: 2.5, depth: 0.2 },
];

/** Sags a sack modeled around the y axis toward +z. */
function slump(vertex: T.Vector3) {
  const angle = Math.atan2(vertex.x, vertex.z);
  const rise = vertex.y / SACK_MOUTH;
  const belly = Math.sin(Math.min(1, rise) * Math.PI) * (0.06 + 0.14 * Math.cos(angle));
  const sprawl = Math.max(0, 1 - rise * 2.5) * (0.1 + 0.07 * Math.sin(angle * 3 + 1));
  const creases = SACK_CREASES.reduce((sum, { angle: at, depth }) => {
    const away = Math.atan2(Math.sin(angle - at), Math.cos(angle - at));
    return sum + depth * rise * Math.exp(-((away / 0.3) ** 2));
  }, 0);
  const spread = 1 + belly + sprawl - creases;
  vertex.x *= spread;
  vertex.z *= spread;
  vertex.y -= rise * rise * (0.02 + vertex.z * 0.5);
  vertex.x += rise * rise * 0.03;
  vertex.z += rise * rise * 0.07;
}

export const moneyBag = () => {
  const sack = [
    [0, 0],
    [0.27, 0],
    [0.32, 0.07],
    [0.31, 0.18],
    [0.25, 0.31],
    [0.2, SACK_MOUTH],
  ].map(([radius, y]) => new T.Vector2(radius, y));
  const cloth = (shape: T.BufferGeometry, color: string) =>
    part(shape, color, (g) => {
      moveVertices(g, slump);
      g.rotateY(SLUMP_ANGLE);
    });
  const coin = (i: number, position: T.Vector3, tilt: number) =>
    part(new T.CylinderGeometry(0.08, 0.08, 0.032, 9), i % 2 ? '#ffcf3f' : '#f2b21d', (g) =>
      g
        .rotateX(tilt)
        .rotateY(i * 1.7)
        .translate(position.x, position.y, position.z)
        .rotateY(SLUMP_ANGLE),
    );
  const heap = Array.from({ length: 10 }, (_, i) => {
    const distance = 0.055 * Math.sqrt(i);
    const position = new T.Vector3(
      Math.sin(i * 2.4) * distance,
      SACK_MOUTH,
      Math.cos(i * 2.4) * distance,
    );
    slump(position);
    position.y += 0.085 - distance * 0.4;
    return coin(i, position, 0.2 + (i % 3) * 0.2);
  });
  const spilled = [
    { at: [0.03, 0.31, 0.33], tilt: 0.75 },
    { at: [-0.06, 0.22, 0.39], tilt: 1.1 },
    { at: [0.1, 0.016, 0.4], tilt: 0 },
    { at: [0.02, 0.045, 0.41], tilt: 0.15 },
    { at: [-0.1, 0.016, 0.4], tilt: 0 },
    { at: [0.24, 0.016, 0.34], tilt: 0 },
  ] as const;
  const rim = new T.TorusGeometry(0.205, 0.045, 5, 14);
  rim.rotateX(Math.PI / 2);
  moveVertices(rim, (vertex) => {
    vertex.y *= 1 + 0.35 * Math.sin(Math.atan2(vertex.x, vertex.z) * 2 + 0.6);
    vertex.y += SACK_MOUTH;
  });
  return [
    cloth(new T.LatheGeometry(sack, 14), '#a9743f'),
    cloth(rim, '#c89257'),
    cloth(new T.CylinderGeometry(0.19, 0.19, 0.02, 14).translate(0, SACK_MOUTH, 0), '#d99a14'),
    ...heap,
    ...spilled.map(({ at, tilt }, i) => coin(i, new T.Vector3(...at), tilt)),
  ];
};

export const books = () => {
  const volume = (color: string, bottom: number, turn: number) =>
    [
      box(color, [0.68, 0.035, 0.5], [0, bottom, 0]),
      box('#f7dfb1', [0.61, 0.115, 0.45], [0, bottom + 0.035, 0]),
      box(color, [0.68, 0.035, 0.5], [0, bottom + 0.15, 0]),
      box(color, [0.065, 0.115, 0.5], [-0.307, bottom + 0.035, 0]),
    ].map((g) => g.rotateY(turn));
  return [
    ...volume('#285e73', 0, -0.08),
    ...volume('#558659', 0.185, 0.24),
    ...volume('#b44135', 0.37, -0.18),
    box(brass, [0.24, 0.012, 0.12], [0.015, 0.555, -0.04]).rotateY(-0.18),
  ];
};

export const scroll = () => {
  const paper = '#f5d796';
  const roll = (y: number) =>
    part(new T.CylinderGeometry(0.09, 0.09, 0.76, 10), paper, (g) =>
      g.rotateZ(Math.PI / 2).translate(0, y, 0.04),
    );
  return [
    box(paper, [0.62, 0.68, 0.04], [0, 0.09, 0]),
    roll(0.09),
    roll(0.77),
    ...[0.4, 0.33, 0.24].map((width, i) =>
      box(wood.walnut, [width, 0.033, 0.014], [width / 2 - 0.2, 0.59 - i * 0.09, 0.025]),
    ),
    part(new T.CylinderGeometry(0.095, 0.095, 0.05, 8), '#ba362c', (g) =>
      g.rotateX(Math.PI / 2).translate(-0.115, 0.29, 0.043),
    ),
  ].map((g) => g.rotateX(-0.18).translate(0, -0.006, 0.05));
};

export const barrel = () => {
  const staves = [new T.Color(wood.oak), new T.Color('#b97a45')];
  const body = part(
    new T.CylinderGeometry(0.27, 0.27, 0.72, 12, 4),
    (_, face) => staves[face % 2]!,
    (g) =>
      moveVertices(g, (v) => {
        const bulge = 1 + 0.2 * (1 - (v.y / 0.36) ** 2);
        v.set(v.x * bulge, v.y + 0.36, v.z * bulge);
      }),
  );
  return [
    body,
    ...[0.1175, 0.5375].map((bottom) => cylinder('#51545b', [0.327, 0.327, 0.065], bottom)),
    cylinder(wood.walnut, [0.265, 0.265, 0.025], 0.7185),
    cylinder(wood.honey, [0.23, 0.23, 0.02], 0.73),
    ...[-0.08, 0.08].map((x) => box(wood.oak, [0.014, 0.005, 0.415], [x, 0.75, 0])),
  ];
};

const glass = '#c4e5ed';
export const MUG_BASE_RADIUS = 0.245;
export const WINE_GLASS_BASE_RADIUS = 0.195;

export const beerMug = () => {
  const foam = '#fff6d9';
  const bubble = (x: number, y: number, z: number, radius: number) =>
    part(new T.IcosahedronGeometry(radius), foam, (g) => g.translate(x, y, z));
  const handle = part(new T.TorusGeometry(0.155, 0.043, 6, 8, Math.PI), glass, (g) =>
    g.rotateZ(-Math.PI / 2).translate(0.215, 0.288, 0),
  );
  return [
    cylinder(glass, [0.235, MUG_BASE_RADIUS, 0.065], 0),
    cylinder('#f2a51e', [0.23, 0.215, 0.45], 0.06),
    handle,
    cylinder(foam, [0.245, 0.237, 0.075], 0.5025),
    bubble(-0.14, 0.575, 0.045, 0.115),
    bubble(0.02, 0.595, -0.085, 0.145),
    bubble(0.135, 0.57, 0.075, 0.11),
    bubble(-0.025, 0.555, 0.155, 0.108),
    bubble(-0.04, 0.47, 0.215, 0.065),
  ].map((g) => g.translate(-0.065, 0, 0));
};

export const wineGlass = () => [
  cylinder(glass, [0.165, WINE_GLASS_BASE_RADIUS, 0.045], 0),
  cylinder(glass, [0.033, 0.045, 0.33], 0.04, 8),
  cylinder(glass, [0.16, 0.032, 0.085], 0.3225),
  cylinder('#a32449', [0.245, 0.16, 0.185], 0.4075),
  cylinder('#cc3455', [0.24, 0.245, 0.04], 0.5925),
  part(
    new T.LatheGeometry(
      [
        new T.Vector2(0.24, 0.6325),
        new T.Vector2(0.224, 0.717),
        new T.Vector2(0.203, 0.717),
        new T.Vector2(0.22, 0.6325),
      ],
      12,
    ),
    glass,
  ),
];
