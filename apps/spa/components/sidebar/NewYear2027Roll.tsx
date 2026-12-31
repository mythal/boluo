import clsx from 'clsx';
import { type FC, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FormattedMessage } from 'react-intl';

type Vec3 = readonly [number, number, number];
// 3x3 row-major rotation matrix
type Mat3 = readonly [number, number, number, number, number, number, number, number, number];

const normalize = ([x, y, z]: Vec3): Vec3 => {
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
};

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const mulMatVec = (m: Mat3, v: Vec3): Vec3 => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];

const mulMat = (a: Mat3, b: Mat3): Mat3 => [
  a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
  a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
  a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
  a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
  a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
  a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
  a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
  a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
  a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
];

const axisAngleMat = (axis: Vec3, angle: number): Mat3 => {
  const [x, y, z] = normalize(axis);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const t = 1 - c;
  return [
    t * x * x + c,
    t * x * y - s * z,
    t * x * z + s * y,
    t * x * y + s * z,
    t * y * y + c,
    t * y * z - s * x,
    t * x * z - s * y,
    t * y * z + s * x,
    t * z * z + c,
  ];
};

const rotX = (a: number): Mat3 => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [1, 0, 0, 0, c, -s, 0, s, c];
};

const rotY = (a: number): Mat3 => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c, 0, s, 0, 1, 0, -s, 0, c];
};

const rotZ = (a: number): Mat3 => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c, -s, 0, s, c, 0, 0, 0, 1];
};

interface Face {
  readonly indices: readonly [number, number, number];
  readonly center: Vec3;
  readonly normal: Vec3;
  readonly right: Vec3;
  readonly up: Vec3;
}

const PHI = (1 + Math.sqrt(5)) / 2;

const ICOSA_VERTICES: readonly Vec3[] = (
  [
    [-1, PHI, 0],
    [1, PHI, 0],
    [-1, -PHI, 0],
    [1, -PHI, 0],
    [0, -1, PHI],
    [0, 1, PHI],
    [0, -1, -PHI],
    [0, 1, -PHI],
    [PHI, 0, -1],
    [PHI, 0, 1],
    [-PHI, 0, -1],
    [-PHI, 0, 1],
  ] as readonly Vec3[]
).map(normalize);

const RAW_FACES: readonly (readonly [number, number, number])[] = [
  [0, 11, 5],
  [0, 5, 1],
  [0, 1, 7],
  [0, 7, 10],
  [0, 10, 11],
  [1, 5, 9],
  [5, 11, 4],
  [11, 10, 2],
  [10, 7, 6],
  [7, 1, 8],
  [3, 9, 4],
  [3, 4, 2],
  [3, 2, 6],
  [3, 6, 8],
  [3, 8, 9],
  [4, 9, 5],
  [2, 4, 11],
  [6, 2, 10],
  [8, 6, 7],
  [9, 8, 1],
];

const vertexAt = (index: number): Vec3 => ICOSA_VERTICES[index] ?? [0, 0, 0];

const ICOSA_FACES: readonly Face[] = RAW_FACES.map(([a, b, c]) => {
  const va = vertexAt(a);
  const vb = vertexAt(b);
  const vc = vertexAt(c);
  const center: Vec3 = [
    (va[0] + vb[0] + vc[0]) / 3,
    (va[1] + vb[1] + vc[1]) / 3,
    (va[2] + vb[2] + vc[2]) / 3,
  ];
  let n = normalize(cross(sub(vb, va), sub(vc, va)));
  let indices: readonly [number, number, number] = [a, b, c];
  if (dot(n, center) < 0) {
    n = [-n[0], -n[1], -n[2]];
    indices = [a, c, b];
  }
  const up = normalize(sub(va, center));
  const right = normalize(cross(up, n));
  return { indices, center, normal: n, right, up };
});

// Maps face 0's local basis (right, up, normal) onto (+X, +Y, +Z) facing the viewer.
const FACE0 = ICOSA_FACES[0] ?? {
  indices: [0, 1, 2] as const,
  center: [0, 0, 1] as const,
  normal: [0, 0, 1] as const,
  right: [1, 0, 0] as const,
  up: [0, 1, 0] as const,
};

const FACE0_REST: Mat3 = [
  FACE0.right[0],
  FACE0.right[1],
  FACE0.right[2],
  FACE0.up[0],
  FACE0.up[1],
  FACE0.up[2],
  FACE0.normal[0],
  FACE0.normal[1],
  FACE0.normal[2],
];

const makeFaceNumbers = (target: number): readonly number[] => {
  const rest: number[] = [];
  for (let n = 1; n <= 20; n += 1) {
    if (n !== target) rest.push(n);
  }
  return [target, ...rest];
};

const TARGET_VALUES = [20, 2, 7] as const;

interface DieState {
  readonly target: number;
  readonly numbers: readonly number[];
  readonly delayMs: number;
  readonly rollDurationMs: number;
  readonly startX: number;
  readonly startY: number;
  readonly endX: number;
  readonly endY: number;
  readonly curveY: number;
  readonly spinAxis: Vec3;
  readonly totalSpin: number;
  readonly restMat: Mat3;
  readonly settleWobbleAxis: Vec3;
  readonly isCrit: boolean;
}

interface Sparkle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rotation: number;
  vr: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'star' | 'dot';
}

const SPARKLE_COLORS = ['#fde68a', '#f5c451', '#fff7d6', '#f7a072', '#a5d8ff'] as const;

const computeDieRadius = (width: number): number => Math.max(32, Math.min(54, (width - 56) / 6.6));
const computeCaptionTop = (width: number, height: number): number =>
  Math.round(height * 0.5 + computeDieRadius(width) * 1.5 + 26);

// Smooth damped 3-bounce height curve on u in [0, 1] -> [0, 1].
const bounceHeight = (u: number): number => {
  if (u <= 0 || u >= 1) return 0;
  if (u < 0.46) {
    const p = u / 0.46;
    return Math.sin(p * Math.PI);
  }
  if (u < 0.76) {
    const p = (u - 0.46) / 0.3;
    return 0.42 * Math.sin(p * Math.PI);
  }
  if (u < 0.94) {
    const p = (u - 0.76) / 0.18;
    return 0.14 * Math.sin(p * Math.PI);
  }
  const p = (u - 0.94) / 0.06;
  return 0.03 * Math.sin(p * Math.PI);
};

const easeOutCubic = (u: number): number => 1 - (1 - u) ** 3;
const easeOutQuart = (u: number): number => 1 - (1 - u) ** 4;

const LIGHT_DIR = normalize([-0.38, 0.56, 0.74]);

const drawDie = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  height: number,
  rot: Mat3,
  numbers: readonly number[],
  glow: number,
  alpha: number,
) => {
  if (alpha <= 0.005) return;

  ctx.save();
  ctx.globalAlpha = alpha;

  // Soft tabletop drop shadow under the die.
  const shadowOffsetX = 6 + height * 16;
  const shadowOffsetY = radius * 0.78 + height * 28;
  const shadowScale = 1 - height * 0.22;
  const shadowAlpha = (0.32 - height * 0.14) * alpha;
  ctx.save();
  ctx.translate(x + shadowOffsetX, y + shadowOffsetY);
  ctx.scale(shadowScale, shadowScale * 0.34);
  const grad = ctx.createRadialGradient(0, 0, radius * 0.1, 0, 0, radius * 1.15);
  grad.addColorStop(0, `rgba(12, 16, 26, ${shadowAlpha})`);
  grad.addColorStop(1, 'rgba(12, 16, 26, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Perspective scale lifts the die toward the camera as it bounces.
  const liftY = y - height * radius * 1.55;
  const scale = radius * (1 + height * 0.24);
  const camDist = 5.4;

  // Subtle celebratory golden halo on landed dice.
  if (glow > 0.01) {
    const halo = ctx.createRadialGradient(x, liftY, scale * 0.2, x, liftY, scale * 1.65);
    halo.addColorStop(0, `rgba(250, 204, 92, ${0.34 * glow})`);
    halo.addColorStop(0.55, `rgba(250, 204, 92, ${0.1 * glow})`);
    halo.addColorStop(1, 'rgba(250, 204, 92, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, liftY, scale * 1.65, 0, Math.PI * 2);
    ctx.fill();
  }

  const transformedVerts = ICOSA_VERTICES.map((v) => mulMatVec(rot, v));
  const project = (v: Vec3): readonly [number, number] => {
    const p = camDist / (camDist - v[2]);
    return [x + v[0] * scale * p, liftY - v[1] * scale * p];
  };

  const projectedVerts = transformedVerts.map(project);

  const visibleFaces: Array<{
    faceIndex: number;
    face: Face;
    depth: number;
    normal: Vec3;
    center: Vec3;
    right: Vec3;
    up: Vec3;
  }> = [];

  for (let i = 0; i < ICOSA_FACES.length; i += 1) {
    const face = ICOSA_FACES[i];
    if (face === undefined) continue;
    const normal = mulMatVec(rot, face.normal);
    if (normal[2] <= -0.05) continue;
    const center = mulMatVec(rot, face.center);
    visibleFaces.push({
      faceIndex: i,
      face,
      depth: center[2],
      normal,
      center,
      right: mulMatVec(rot, face.right),
      up: mulMatVec(rot, face.up),
    });
  }

  visibleFaces.sort((a, b) => a.depth - b.depth);

  for (const item of visibleFaces) {
    const [ia, ib, ic] = item.face.indices;
    const pa = projectedVerts[ia];
    const pb = projectedVerts[ib];
    const pc = projectedVerts[ic];
    if (pa === undefined || pb === undefined || pc === undefined) continue;

    // Cull backfaces in 2D screen space as well (with perspective).
    const area2 = (pb[0] - pa[0]) * (pc[1] - pa[1]) - (pb[1] - pa[1]) * (pc[0] - pa[0]);
    if (area2 >= 0) continue;

    const diffuse = Math.max(0, dot(item.normal, LIGHT_DIR));
    const specular = Math.pow(Math.max(0, item.normal[2] * 0.7 + diffuse * 0.55), 8);
    const isTargetFace = item.faceIndex === 0;

    // Deep obsidian-navy resin body with warm gold highlight on the landed target face.
    const baseR = 26 + diffuse * 38 + specular * 28 + (isTargetFace ? glow * 30 : 0);
    const baseG = 32 + diffuse * 44 + specular * 26 + (isTargetFace ? glow * 22 : 0);
    const baseB = 48 + diffuse * 54 + specular * 22 - (isTargetFace ? glow * 6 : 0);

    ctx.beginPath();
    ctx.moveTo(pa[0], pa[1]);
    ctx.lineTo(pb[0], pb[1]);
    ctx.lineTo(pc[0], pc[1]);
    ctx.closePath();
    ctx.fillStyle = `rgb(${Math.round(baseR)}, ${Math.round(baseG)}, ${Math.round(baseB)})`;
    ctx.fill();

    // Beveled metallic gold edge lines.
    const edgeAlpha = 0.45 + diffuse * 0.4 + (isTargetFace ? glow * 0.15 : 0);
    ctx.strokeStyle = `rgba(244, 210, 122, ${Math.min(1, edgeAlpha)})`;
    ctx.lineWidth = isTargetFace && glow > 0.2 ? 1.8 : 1.15;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Project the number flat onto the triangle face with true 3D foreshortening.
    const value = numbers[item.faceIndex];
    if (item.normal[2] > 0.12 && value !== undefined) {
      const textScale = 0.44;
      const pCenter = project(item.center);
      const pRight = project([
        item.center[0] + item.right[0] * textScale,
        item.center[1] + item.right[1] * textScale,
        item.center[2] + item.right[2] * textScale,
      ]);
      const pDown = project([
        item.center[0] - item.up[0] * textScale,
        item.center[1] - item.up[1] * textScale,
        item.center[2] - item.up[2] * textScale,
      ]);

      const mA = (pRight[0] - pCenter[0]) / 24;
      const mB = (pRight[1] - pCenter[1]) / 24;
      const mC = (pDown[0] - pCenter[0]) / 24;
      const mD = (pDown[1] - pCenter[1]) / 24;

      ctx.save();
      ctx.transform(mA, mB, mC, mD, pCenter[0], pCenter[1]);
      ctx.font = '700 19px ui-sans-serif, system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const inkAlpha = Math.min(1, (item.normal[2] - 0.08) * 1.4);
      ctx.fillStyle =
        isTargetFace && glow > 0.1
          ? `rgba(255, 245, 204, ${inkAlpha})`
          : `rgba(246, 218, 138, ${inkAlpha * 0.92})`;
      ctx.fillText(String(value), 0, 3);
      if (value === 6 || value === 9) {
        ctx.fillRect(-4.5, 11.5, 9, 1.6);
      }
      ctx.restore();
    }
  }

  ctx.restore();
};

const drawSparkle = (ctx: CanvasRenderingContext2D, s: Sparkle, fadeAlpha: number) => {
  const t = s.life / s.maxLife;
  const alpha = (t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8) * fadeAlpha;
  if (alpha <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(s.x, s.y);
  ctx.rotate(s.rotation);
  ctx.fillStyle = s.color;

  if (s.kind === 'star') {
    const r = s.size;
    const inner = r * 0.28;
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4;
      const d = i % 2 === 0 ? r : inner;
      if (i === 0) ctx.moveTo(Math.cos(a) * d, Math.sin(a) * d);
      else ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
    }
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, s.size * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
};

type CaptionPhase = 'hidden' | 'shown' | 'fading';

interface Props {
  onDone: () => void;
}

const NewYear2027Roll: FC<Props> = ({ onDone }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);
  const [captionPhase, setCaptionPhase] = useState<CaptionPhase>('hidden');
  const [captionTopPx, setCaptionTopPx] = useState(() =>
    typeof window === 'undefined' ? 0 : computeCaptionTop(window.innerWidth, window.innerHeight),
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const applySize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    const onResize = () => {
      applySize();
      setCaptionTopPx(computeCaptionTop(width, height));
    };
    applySize();
    window.addEventListener('resize', onResize);

    const dieRadius = computeDieRadius(width);
    const spacing = dieRadius * 2.08;
    const centerX = width / 2;
    const centerY = height * 0.5;

    // Stagger vertically and tilt organically so the three dice land in a cozy, tossed cluster.
    const ySign = Math.random() < 0.5 ? 1 : -1;
    const baseYOffsets = [
      ySign * (0.14 + Math.random() * 0.24),
      -ySign * (0.2 + Math.random() * 0.22),
      ySign * (0.04 + Math.random() * 0.26),
    ] as const;
    const baseZAngles = [
      -(0.12 + Math.random() * 0.18),
      (Math.random() - 0.5) * 0.38,
      0.1 + Math.random() * 0.2,
    ] as const;
    const landingOrder = [0, 1, 2];
    if (Math.random() < 0.5) {
      const tmp = landingOrder[1];
      landingOrder[1] = landingOrder[2] ?? 2;
      landingOrder[2] = tmp ?? 1;
    }

    const dice: DieState[] = TARGET_VALUES.map((target, index) => {
      const slotOffset = (index - 1) * spacing;
      const jitterX = (Math.random() - 0.5) * dieRadius * 0.22;
      const yOffset = (baseYOffsets[index] ?? 0) * dieRadius;
      const zAngle = baseZAngles[index] ?? 0;
      const restTilt = mulMat(
        rotZ(zAngle),
        mulMat(rotY((Math.random() - 0.5) * 0.32), rotX(-0.1 + (Math.random() - 0.5) * 0.24)),
      );
      const spinAxis = normalize([
        0.4 + Math.random() * 0.75,
        (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.65),
        (Math.random() - 0.5) * 0.7,
      ]);
      const revolutions = 2.4 + Math.random() * 1.4;
      const order = landingOrder[index] ?? index;
      const entrySpreadY = (index - 1) * dieRadius * 1.9 + (Math.random() - 0.5) * dieRadius * 2.4;

      return {
        target,
        numbers: makeFaceNumbers(target),
        delayMs: order * (55 + Math.random() * 65),
        rollDurationMs: 1000 + order * 115 + Math.random() * 170,
        startX: -dieRadius * (1.3 + Math.random() * 1.3) - index * dieRadius * 0.65,
        startY: centerY + entrySpreadY - dieRadius * 0.8,
        endX: centerX + slotOffset + jitterX,
        endY: centerY + yOffset,
        curveY: (Math.random() - 0.5) * dieRadius * 1.9,
        spinAxis,
        totalSpin: Math.PI * 2 * revolutions,
        restMat: mulMat(restTilt, FACE0_REST),
        settleWobbleAxis: normalize([Math.random() - 0.5, Math.random() - 0.5, 0.25]),
        isCrit: target === 20,
      };
    });

    const sparkles: Sparkle[] = [];
    const burstDone = dice.map(() => false);
    const spawnBurst = (cx: number, cy: number, count: number, spread: number) => {
      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
        const speed = spread * (0.45 + Math.random() * 0.85);
        sparkles.push({
          x: cx + Math.cos(angle) * dieRadius * 0.55,
          y: cy + Math.sin(angle) * dieRadius * 0.55,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 28,
          size: 3.5 + Math.random() * 4.5,
          rotation: Math.random() * Math.PI,
          vr: (Math.random() - 0.5) * 4.5,
          life: 0,
          maxLife: 0.75 + Math.random() * 0.55,
          color: SPARKLE_COLORS[i % SPARKLE_COLORS.length] ?? '#fde68a',
          kind: i % 3 === 0 ? 'dot' : 'star',
        });
      }
    };

    const allLandedAt = reducedMotion
      ? 260
      : Math.max(...dice.map((d) => d.delayMs + d.rollDurationMs));
    const holdDurationMs = 3100;
    const fadeDurationMs = 680;
    const totalDurationMs = allLandedAt + holdDurationMs + fadeDurationMs;

    let phase: CaptionPhase = 'hidden';

    let rafId = 0;
    const startTime = performance.now();
    let prevTime = startTime;

    const frame = (now: number) => {
      const elapsed = now - startTime;
      const dt = Math.min(0.05, (now - prevTime) / 1000);
      prevTime = now;

      if (phase === 'hidden' && elapsed >= allLandedAt) {
        phase = 'shown';
        setCaptionPhase('shown');
      } else if (phase === 'shown' && elapsed >= allLandedAt + holdDurationMs) {
        phase = 'fading';
        setCaptionPhase('fading');
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const fadeOut =
        elapsed <= allLandedAt + holdDurationMs
          ? 1
          : Math.max(0, 1 - (elapsed - allLandedAt - holdDurationMs) / fadeDurationMs);

      for (let i = 0; i < dice.length; i += 1) {
        const die = dice[i];
        if (die === undefined) continue;

        if (reducedMotion) {
          const fadeIn = Math.min(1, elapsed / 280);
          drawDie(
            ctx,
            die.endX,
            die.endY,
            dieRadius,
            0,
            die.restMat,
            die.numbers,
            die.isCrit ? 0.85 : 0.45,
            fadeIn * fadeOut,
          );
          continue;
        }

        const local = elapsed - die.delayMs;
        if (local < 0) continue;

        const u = Math.min(1, local / die.rollDurationMs);
        const moveT = easeOutCubic(u);
        const spinT = easeOutQuart(u);
        const x = die.startX + (die.endX - die.startX) * moveT;
        const y =
          die.startY + (die.endY - die.startY) * moveT + die.curveY * Math.sin(moveT * Math.PI);
        const h = bounceHeight(u);

        let rot: Mat3;
        if (u < 1) {
          const remaining = die.totalSpin * (1 - spinT);
          rot = mulMat(axisAngleMat(die.spinAxis, remaining), die.restMat);
        } else {
          const settleSec = (local - die.rollDurationMs) / 1000;
          const wobble = Math.sin(settleSec * 22) * Math.exp(-settleSec * 9) * 0.08;
          rot =
            Math.abs(wobble) > 0.001
              ? mulMat(axisAngleMat(die.settleWobbleAxis, wobble), die.restMat)
              : die.restMat;
        }

        let glow = 0;
        if (u >= 1) {
          const settledMs = local - die.rollDurationMs;
          const ramp = Math.min(1, settledMs / 260);
          const pulse = 0.88 + 0.12 * Math.sin(settledMs / 240);
          glow = (die.isCrit ? 1 : 0.55) * ramp * pulse;

          if (!burstDone[i]) {
            burstDone[i] = true;
            spawnBurst(die.endX, die.endY, die.isCrit ? 18 : 10, die.isCrit ? 150 : 105);
          }
        }

        drawDie(
          ctx,
          x,
          y,
          dieRadius,
          h,
          rot,
          die.numbers,
          glow,
          Math.min(1, local / 110) * fadeOut,
        );
      }

      for (let i = sparkles.length - 1; i >= 0; i -= 1) {
        const s = sparkles[i];
        if (s === undefined) continue;
        s.life += dt;
        if (s.life >= s.maxLife) {
          sparkles.splice(i, 1);
          continue;
        }
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vx *= 0.96;
        s.vy = s.vy * 0.96 + 75 * dt;
        s.rotation += s.vr * dt;
        drawSparkle(ctx, s, fadeOut);
      }

      if (elapsed < totalDurationMs) {
        rafId = window.requestAnimationFrame(frame);
      } else {
        onDoneRef.current();
      }
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div aria-hidden="true" className="z-lightbox pointer-events-none fixed inset-0 select-none">
      <canvas ref={canvasRef} className="block h-full w-full" />
      <div className="fixed inset-x-4 flex justify-center" style={{ top: captionTopPx }}>
        <p
          className={clsx(
            'rounded-full border border-[#f4d27a]/65 bg-[#1b2130]/90 px-4 py-1.5 text-center text-sm font-medium tracking-wide text-[#fff4cc] shadow-lg backdrop-blur-xs transition-all motion-reduce:transition-opacity',
            captionPhase === 'shown' && 'translate-y-0 opacity-100 duration-500 ease-out',
            captionPhase === 'hidden' && 'translate-y-2 opacity-0 duration-150',
            captionPhase === 'fading' && 'translate-y-0 opacity-0 duration-700 ease-in',
          )}
        >
          <FormattedMessage defaultMessage="Play tabletop RPGs on Boluo for the rest of our lives, okay?" />
        </p>
      </div>
    </div>,
    document.body,
  );
};

export default NewYear2027Roll;
