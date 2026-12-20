import * as T from 'three';
import type { Pixel } from '../../editor/layout';
import { brass, stone, wood } from '../finishes';
import { box, edgesOf, facets, part } from './geometry';

export const signpost = () => [
  box(wood.walnut, [0.105, 0.56, 0.105], [0, 0, 0]),
  box(wood.oak, [0.78, 0.46, 0.115], [0, 0.49, 0]),
  box('#f4d398', [0.69, 0.37, 0.13], [0, 0.535, 0]),
  // Short strokes suggest writing on both faces without implying a direction.
  box(wood.walnut, [0.48, 0.04, 0.14], [0, 0.765, 0]),
  box(wood.walnut, [0.32, 0.04, 0.14], [0, 0.635, 0]),
];

export const ladder = () =>
  [
    ...[-0.235, 0.235].map((x) => box(wood.oak, [0.085, 1.08, 0.09], [x, 0, 0])),
    ...[0.14, 0.38, 0.62, 0.86].map((y) => box(wood.honey, [0.41, 0.075, 0.07], [0, y, 0])),
  ].map((g) => g.rotateX(-0.24).translate(0, 0.01, 0.13));

export const chair = () => [
  ...[-0.21, 0.21].flatMap((x) => [
    box(wood.walnut, [0.069, 0.39, 0.069], [x, 0, 0.19]),
    box(wood.walnut, [0.069, 0.89, 0.069], [x, 0, -0.19]),
  ]),
  box(wood.honey, [0.54, 0.085, 0.5], [0, 0.35, 0]),
  box(wood.oak, [0.52, 0.135, 0.085], [0, 0.77, -0.19]),
  box(wood.oak, [0.38, 0.062, 0.058], [0, 0.59, -0.19]),
];

export const tombstone = () => {
  const carving = stone.shadow;
  return [
    box(stone.slate, [0.64, 0.07, 0.36], [0, 0, 0]),
    box(stone.ash, [0.55, 0.07, 0.245], [0, 0.07, 0]),
    box(stone.limestone, [0.46, 0.4, 0.15], [0, 0.09, 0]),
    part(new T.CylinderGeometry(0.23, 0.23, 0.15, 12, 1, false, 0, Math.PI), stone.limestone, (g) =>
      g
        .rotateZ(Math.PI / 2)
        .rotateY(Math.PI / 2)
        .translate(0, 0.49, 0),
    ),
    box(carving, [0.05, 0.3, 0.17], [0, 0.24, 0]),
    box(carving, [0.2, 0.05, 0.17], [0, 0.4, 0]),
  ];
};

export const door = () => [
  ...[-0.426, 0.426].flatMap((x) => [
    box(wood.walnut, [0.12, 0.82, 0.24], [x, 0, 0]),
    box(stone.slate, [0.145, 0.15, 0.3], [x, 0, 0]),
  ]),
  box(wood.walnut, [0.99, 0.115, 0.29], [0, 0.8, 0]),
  box(wood.shadow, [0.74, 0.8, 0.092], [0, 0, 0]),
  ...[-2, -1, 0, 1, 2].map((i) =>
    box(i % 2 ? wood.oak : '#bb7846', [0.134, 0.77, 0.11], [i * 0.145, 0.01, 0]),
  ),
  ...[0.15, 0.59].map((y) => box(wood.walnut, [0.72, 0.078, 0.136], [0, y, 0])),
  box(wood.shadow, [0.12, 0.18, 0.14], [0.247, 0.29, 0]),
  box(brass, [0.086, 0.086, 0.22], [0.247, 0.35, 0]),
];

export const windowFrame = () => [
  box(stone.ash, [0.96, 0.19, 0.23], [0, 0, 0]),
  box(wood.honey, [0.99, 0.075, 0.32], [0, 0.19, 0]),
  ...[-0.427, 0.427].map((x) => box(wood.walnut, [0.096, 0.65, 0.18], [x, 0.265, 0])),
  // Slim rails on either face leave the actual glass edge visible from above.
  ...[-0.074, 0.074].map((z) => box(wood.walnut, [0.758, 0.075, 0.032], [0, 0.84, z])),
  ...[-0.203, 0.203].map((x) => box('#80d2e8', [0.352, 0.65, 0.116], [x, 0.265, 0])),
  box(wood.oak, [0.054, 0.65, 0.15], [0, 0.265, 0]),
  box(wood.oak, [0.758, 0.054, 0.145], [0, 0.52, 0]),
  ...[-0.2, 0.2].map((x) =>
    box('#e1fbff', [0.045, 0.225, 0.12], [0, 0, 0])
      .rotateZ(-0.62)
      .translate(x - 0.065, 0.595, 0),
  ),
];

const extruded = (color: string, outline: readonly Pixel[], height: number, bottom = 0) =>
  part(
    new T.ExtrudeGeometry(new T.Shape(outline.map(({ x, y }) => new T.Vector2(x, -y))), {
      depth: height,
      bevelEnabled: false,
    }),
    color,
    (g) => g.rotateX(-Math.PI / 2).translate(0, bottom, 0),
  );

const along = ({ from, to }: { from: Pixel; to: Pixel }, t: number): Pixel => ({
  x: from.x + (to.x - from.x) * t,
  y: from.y + (to.y - from.y) * t,
});

const scaledOutline = (corners: readonly Pixel[], factor: number) =>
  corners.map(({ x, y }) => ({ x: x * factor, y: y * factor }));

export const brickSilhouette = (corners: readonly Pixel[]) =>
  extruded('#b86349', scaledOutline(corners, 0.98), 0.488);

export const brickwork = (corners: readonly Pixel[]) => {
  const courseHeight = 0.17;
  const mortar = 0.022;
  const brickColors = ['#b86349', '#9f513c', '#cd7954'];
  const scaled = (factor: number) => scaledOutline(corners, factor);
  const outerEdges = edgesOf(scaled(0.98));
  // Both outlines taper toward the corners, so bricks of neighboring sides meet without overlap.
  const innerEdges = edgesOf(scaled(0.78));
  const coping = edgesOf(scaled(0.47));
  const bricks = [0, 1, 2].flatMap((course) =>
    outerEdges.flatMap((outer, side) => {
      const inner = (course === 2 ? coping : innerEdges)[side]!;
      const joints = course % 2 ? [0, 0.25, 0.75, 1] : [0, 0.5, 1];
      return joints.slice(1).map((joint, i) => {
        const start = i === 0 ? 0 : joints[i]! + mortar / 2;
        const end = joint === 1 ? 1 : joint - mortar / 2;
        return extruded(
          brickColors[(course + side + i) % brickColors.length]!,
          [along(outer, start), along(outer, end), along(inner, end), along(inner, start)],
          courseHeight - mortar,
          course * courseHeight,
        );
      });
    }),
  );
  return [
    extruded('#d8c7ae', scaled(0.94), courseHeight * 3 - mortar * 1.35),
    extruded('#a95a42', scaled(0.43), mortar, courseHeight * 3 - mortar * 2),
    ...bricks,
  ];
};

export const coffin = () => {
  const outline = [
    { x: -0.15, y: -0.45 },
    { x: 0.15, y: -0.45 },
    { x: 0.27, y: -0.21 },
    { x: 0.15, y: 0.45 },
    { x: -0.15, y: 0.45 },
    { x: -0.27, y: -0.21 },
  ];
  return [
    extruded(wood.walnut, scaledOutline(outline, 0.94), 0.25, 0),
    extruded(wood.shadow, outline, 0.045, 0.25),
    extruded(wood.oak, scaledOutline(outline, 0.91), 0.055, 0.295),
    box(brass, [0.064, 0.025, 0.48], [0, 0.35, -0.06]),
    box(brass, [0.28, 0.026, 0.064], [0, 0.35, -0.16]),
  ];
};

export const bed = () => [
  ...[-0.245, 0.245].flatMap((x) => [
    box(wood.walnut, [0.075, 0.55, 0.075], [x, 0, -0.4]),
    box(wood.walnut, [0.075, 0.26, 0.075], [x, 0, 0.4]),
  ]),
  box(wood.oak, [0.52, 0.29, 0.065], [0, 0.2, -0.4]),
  box(wood.oak, [0.56, 0.12, 0.84], [0, 0.1, 0]),
  box('#fff2da', [0.54, 0.105, 0.76], [0, 0.22, 0.015]),
  box('#fffaf0', [0.39, 0.09, 0.18], [0, 0.325, -0.24]),
  box('#387b9d', [0.58, 0.16, 0.51], [0, 0.205, 0.156]),
  box('#78b9c6', [0.59, 0.175, 0.1], [0, 0.2, -0.055]),
];

export const sofa = () => [
  box(wood.walnut, [0.81, 0.09, 0.49], [0, 0, 0]),
  box('#226064', [0.93, 0.16, 0.59], [0, 0.09, 0]),
  ...[-1, 1].flatMap((side) => [
    box('#347f80', [0.135, 0.24, 0.6], [side * 0.404, 0.235, 0]),
    box('#65b6a4', [0.325, 0.115, 0.44], [side * 0.166, 0.25, 0.08]),
    box('#479d95', [0.328, 0.39, 0.165], [side * 0.167, 0.24, -0.175]).rotateX(-0.13),
  ]),
];

export const tent = () => {
  const canvas = new T.Shape();
  canvas.moveTo(-0.46, 0);
  canvas.lineTo(0, 0.71);
  canvas.lineTo(0.46, 0);
  const opening = new T.Vector3(0, 0.56, 0.37);
  const left = new T.Vector3(-0.236, 0, 0.37);
  const right = new T.Vector3(0.236, 0, 0.37);
  return [
    part(new T.ExtrudeGeometry(canvas, { depth: 0.73, bevelEnabled: false }), '#ed9932', (g) =>
      g.translate(0, 0, -0.365),
    ),
    facets([left, right, opening], '#423334'),
    facets(
      [
        new T.Vector3(-0.39, 0.055, 0.41),
        left,
        opening,
        right,
        new T.Vector3(0.39, 0.055, 0.41),
        opening,
      ],
      '#ffcb67',
    ),
    box(wood.walnut, [0.048, 0.048, 0.88], [0, 0.675, 0]),
    ...[-1, 1].flatMap((side) =>
      [-0.34, 0.34].map((z) =>
        box('#b85528', [0.032, 0.821, 0.046], [0, 0, 0])
          .rotateZ(side * 0.575)
          .translate(side * 0.455, 0.012, z),
      ),
    ),
  ];
};

export const torii = () => {
  const vermilion = '#e34b2c';
  const charcoal = '#37333b';
  const cap = new T.Shape();
  cap.moveTo(-0.5, 0.98);
  cap.quadraticCurveTo(0, 0.86, 0.5, 0.98);
  cap.lineTo(0.465, 0.9);
  cap.quadraticCurveTo(0, 0.8, -0.465, 0.9);
  return [
    ...[-1, 1].flatMap((side) => [
      part(new T.CylinderGeometry(0.048, 0.06, 0.8, 8), vermilion, (g) =>
        g
          .translate(0, 0.4, 0)
          .rotateZ(side * 0.06)
          .translate(side * 0.31, 0.01, 0),
      ),
      part(new T.CylinderGeometry(0.066, 0.075, 0.145, 8), charcoal, (g) =>
        g.translate(side * 0.307, 0.0725, 0),
      ),
    ]),
    box(vermilion, [0.82, 0.07, 0.085], [0, 0.56, 0]),
    box(vermilion, [0.86, 0.092, 0.135], [0, 0.79, 0]),
    box(vermilion, [0.118, 0.16, 0.09], [0, 0.63, 0]),
    box(brass, [0.083, 0.12, 0.101], [0, 0.65, 0]),
    part(
      new T.ExtrudeGeometry(cap, { depth: 0.18, bevelEnabled: false, curveSegments: 5 }),
      charcoal,
      (g) => g.translate(0, 0, -0.09),
    ),
  ];
};
