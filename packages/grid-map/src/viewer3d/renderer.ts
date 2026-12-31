import * as T from 'three';
import CameraControls from 'camera-controls';
import { canvasToPng } from '../editor/canvas';
import type { LaserProjection } from '../editor/laser';
import type { CellOutline, Pixel } from '../editor/layout';
import { prefersReducedMotion } from '../editor/reducedMotion';
import type { TwemojiCache } from '../editor/twemoji';
import type { Point } from '../model';
import { paintBackdrop } from './backdrop';
import { cameraMotionClock } from './cameraMotion';
import { captureCamera } from './captureCamera';
import {
  cardFacing,
  DEFAULT_CAMERA_OFFSET,
  sideFacing,
  type CellShape,
  type Projection,
} from './projection';
import { hopTurn } from './hopTurn';
import { DETAIL_ZOOM, MIN_POLAR } from './standing';
import { buildTable, GROUND, type HeldPiece } from './table';
import { snapView, type ViewAngles } from './viewSnap';

const { Vector2, Vector3, Vector4, Quaternion, Matrix4, Spherical, Box3, Sphere, Raycaster } = T;
CameraControls.install({
  THREE: { Vector2, Vector3, Vector4, Quaternion, Matrix4, Spherical, Box3, Sphere, Raycaster },
});

const OVERLAY_LIFT = 0.015;
const CAPTURE_PIXEL_RATIO = 3;
const MIN_CAPTURE_SIDE = 1024;
const MAX_CAPTURE_PIXELS = 12_000_000;

function createScene() {
  const scene = new T.Scene();
  const sun = new T.DirectionalLight(0xfff4df, 2.3);
  sun.position.set(-6, 12, 5);
  scene.add(sun, new T.HemisphereLight(0xffffff, 0x9aa3b2, 1.7));

  return scene;
}

export function createRenderer(
  canvas: HTMLCanvasElement,
  pose: { current: string | null },
  fail: () => void,
  selection: SVGPathElement,
  onDraw: () => void,
) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = createScene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 800);
  camera.position.set(0, 200, 200);
  const controls = new CameraControls(camera, canvas);
  const smooth = !prefersReducedMotion();
  controls.minPolarAngle = MIN_POLAR;
  controls.maxPolarAngle = 1.34;
  controls.minZoom = 0.2;
  controls.maxZoom = 500;
  controls.mouseButtons.wheel = CameraControls.ACTION.ZOOM;
  controls.touches.two = CameraControls.ACTION.TOUCH_ZOOM_TRUCK;

  const motion = cameraMotionClock();
  const target = new Vector3();
  let frame = 0;
  let last = 0;
  let table: ReturnType<typeof buildTable> | undefined;
  let focusLayer: string | null = null;
  let marker: CellShape | null = null;
  let width = 1;
  let height = 1;
  let fit = true;
  let zoomTarget: number | null = null;
  let grid: Projection['board']['grid'] = 'square';
  let facing: ReturnType<typeof hopTurn> | null = null;
  let side: ReturnType<typeof hopTurn> | null = null;

  function toScreen(x: number, y: number, z: number): Pixel {
    const projected = new T.Vector3(x, y, z).project(camera);
    return {
      x: ((projected.x + 1) * canvas.clientWidth) / 2,
      y: ((1 - projected.y) * canvas.clientHeight) / 2,
    };
  }

  function rayThrough({ x, y }: Pixel) {
    const rect = canvas.getBoundingClientRect();
    const ray = new Raycaster();
    ray.setFromCamera(
      new Vector2((2 * (x - rect.left)) / rect.width - 1, 1 - (2 * (y - rect.top)) / rect.height),
      camera,
    );
    return ray;
  }

  const groundAt = (point: Pixel) => rayThrough(point).ray.intersectPlane(GROUND, new Vector3());

  function laserProjection(): LaserProjection | null {
    if (!table) return null;
    const { surfaceYAt } = table;
    const origin = toScreen(0, 0, 0);
    const right = toScreen(1, 0, 0);
    const up = toScreen(0, 1, 0);
    const down = toScreen(0, 0, 1);
    return {
      cellSize: camera.zoom,
      planeAt(point) {
        const height = surfaceYAt(point) + OVERLAY_LIFT;
        return {
          a: right.x - origin.x,
          b: right.y - origin.y,
          c: down.x - origin.x,
          d: down.y - origin.y,
          e: origin.x + height * (up.x - origin.x),
          f: origin.y + height * (up.y - origin.y),
        };
      },
    };
  }

  /** Where a cell's top surface is on screen. */
  function cellOutline(cell: CellShape): CellOutline | null {
    if (!table) return null;
    const y = table.surfaceYOf(cell) + OVERLAY_LIFT;
    const { center, corners } = cell;
    return {
      center: toScreen(center.x, y, center.y),
      corners: corners.map((p) => toScreen(center.x + p.x, y, center.y + p.y)),
    };
  }

  function drawSelection() {
    const outline = marker && cellOutline(marker);
    selection.setAttribute(
      'd',
      outline ? `M${outline.corners.map(({ x, y }) => `${x},${y}`).join('L')}Z` : '',
    );
  }

  function animateTable(dt: number, zoom = camera.zoom, targetTable = table): boolean {
    if (!targetTable) return false;
    const turnSeconds = smooth ? dt : Infinity;
    const facingTarget = cardFacing(grid, controls.azimuthAngle, facing?.target() ?? null);
    facing ??= hopTurn(facingTarget);
    const sideTarget = sideFacing(grid, controls.azimuthAngle, side?.target() ?? null);
    side ??= hopTurn(sideTarget);
    const animating = targetTable.animate({
      dt,
      motion,
      azimuth: controls.azimuthAngle,
      facing: facing.advance(facingTarget, turnSeconds),
      side: side.advance(sideTarget, turnSeconds),
      polar: controls.polarAngle,
      zoom,
      instant: targetTable !== table || !smooth,
    });
    return animating || facing.isTurning() || side.isTurning();
  }

  function draw(now: number) {
    frame = 0;
    const dt = last ? Math.min((now - last) / 1000, 0.1) : 0.016;
    last = now;
    const moving = controls.update(dt);
    if (smooth) motion.update(camera, controls.getTarget(target, false), moving, dt);
    const animating = animateTable(Math.min(dt, 0.05));
    renderer.render(scene, camera);
    drawSelection();
    onDraw();
    if (moving || animating) invalidate();
    else last = 0;
  }

  function invalidate() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  controls.addEventListener('control', () => {
    fit = false;
    zoomTarget = null;
    invalidate();
  });

  function targetAngles(): ViewAngles {
    const { theta, phi } = controls.getSpherical(new Spherical());
    return { azimuth: theta, polar: phi };
  }

  let dragStart: ViewAngles | null = null;
  controls.addEventListener('controlstart', () => {
    // Every added finger starts again, but only lifting the last one ends.
    dragStart ??= targetAngles();
  });
  controls.addEventListener('controlend', () => {
    const view = targetAngles();
    const rotated = dragStart?.azimuth !== view.azimuth || dragStart.polar !== view.polar;
    dragStart = null;
    if (!rotated) return;
    const snapped = snapView(grid, view);
    void controls.rotateTo(snapped.azimuth, snapped.polar, smooth);
    invalidate();
  });

  // camera-controls ignores drags after a release until its next update.
  const releaseEvents = ['pointerup', 'pointercancel'] as const;
  for (const type of releaseEvents) document.addEventListener(type, invalidate);

  function reset(animate = false) {
    fit = true;
    zoomTarget = null;
    const x = width / 2;
    const z = height / 2;
    const mid = 0.3;
    const elevation = (44 * Math.PI) / 180;
    const { x: offsetX, z: offsetZ } = DEFAULT_CAMERA_OFFSET;
    const distance = Math.hypot(offsetX, offsetZ);
    const sin = offsetX / distance;
    const cos = offsetZ / distance;
    void controls.setLookAt(
      x + offsetX,
      distance * Math.tan(elevation) + mid,
      z + offsetZ,
      x,
      mid,
      z,
      animate,
    );
    const spanX = cos * width + sin * height + 1.2;
    const spanY = (sin * width + cos * height) * Math.sin(elevation) + 2.4;
    void controls.zoomTo(
      0.92 * Math.min(canvas.clientWidth / spanX, canvas.clientHeight / spanY),
      animate,
    );
    if (!animate) controls.update(0);
    invalidate();
  }

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.left = -w / 2;
    camera.right = w / 2;
    camera.top = h / 2;
    camera.bottom = -h / 2;
    camera.updateProjectionMatrix();
    if (fit) reset();
    invalidate();
  }

  if (pose.current) {
    controls.fromJSON(pose.current, false);
    fit = false;
  }
  // Restoring a pose also restores the smoothing it was saved with.
  controls.smoothTime = smooth ? 0.18 : 0.001;
  controls.draggingSmoothTime = smooth ? 0.035 : 0.001;

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  canvas.addEventListener('webglcontextlost', fail);

  return {
    laserProjection,
    cellOutline,
    highlight(tile: CellShape | null) {
      marker = tile;
      drawSelection();
    },
    focus(layerId: string | null) {
      if (focusLayer === layerId) return;
      focusLayer = layerId;
      table?.applyFocus(focusLayer);
      invalidate();
    },
    update(
      data: Projection,
      emoji: TwemojiCache,
      nextFocus: string | null,
      held: HeldPiece | null,
    ) {
      focusLayer = nextFocus;
      const previous = table;
      table = buildTable(data, emoji, previous, held);
      if (previous) scene.remove(previous.group);
      table.applyFocus(focusLayer);
      if (data.board.grid !== grid) {
        facing = null;
        side = null;
      }
      grid = data.board.grid;
      animateTable(0);
      scene.add(table.group);
      width = data.width;
      height = data.height;
      if (!previous) resize();
      else if (fit) reset();
      invalidate();
    },
    refreshEmoji() {
      table?.refreshEmoji();
      invalidate();
    },
    pick(x: number, y: number) {
      return table?.pick(rayThrough({ x, y }), focusLayer) ?? null;
    },
    // By how far the drag runs over the board, not by the cell under the pointer: a piece is
    // held anywhere up its height, well off the spot it stands on.
    carry(from: CellShape, start: Pixel, pointer: Pixel): Point | null {
      const a = groundAt(start);
      const b = groundAt(pointer);
      if (!table || !a || !b) return null;
      return table.cellAt(from.center.x + b.x - a.x, from.center.y + b.z - a.z);
    },
    lockView(locked: boolean) {
      controls.enabled = !locked;
    },
    rotate(direction: number) {
      fit = false;
      void controls.rotate((direction * Math.PI) / 2, 0, smooth);
      invalidate();
    },
    zoom(factor: number) {
      fit = false;
      zoomTarget = T.MathUtils.clamp(
        (zoomTarget ?? camera.zoom) * factor,
        controls.minZoom,
        controls.maxZoom,
      );
      void controls.zoomTo(zoomTarget, smooth);
      invalidate();
    },
    reset: () => reset(smooth),
    capture(unfilteredProjection?: Projection): Promise<Blob> | null {
      if (!table) return null;
      const image = document.createElement('canvas');
      const ctx = image.getContext('2d');
      if (ctx == null) throw new Error('Canvas is not available');
      const screenRatio = renderer.getPixelRatio();
      const unfilteredTable = unfilteredProjection
        ? buildTable(unfilteredProjection, table.emoji)
        : null;
      try {
        const source = unfilteredTable ?? table;
        const captureScene = unfilteredTable ? createScene() : scene;
        if (unfilteredTable) {
          unfilteredTable.applyFocus(focusLayer);
          captureScene.add(unfilteredTable.group);
        }
        animateTable(0, Math.max(camera.zoom, DETAIL_ZOOM), source);
        const view = captureCamera(camera, source.group);
        const longestSide = Math.max(view.width, view.height);
        const captureRatio = Math.min(
          Math.max(CAPTURE_PIXEL_RATIO, MIN_CAPTURE_SIDE / longestSide),
          Math.sqrt(MAX_CAPTURE_PIXELS / (view.width * view.height)),
          renderer.capabilities.maxTextureSize / longestSide,
        );
        renderer.setDrawingBufferSize(view.width, view.height, captureRatio);
        renderer.render(captureScene, view.camera);
        image.width = canvas.width;
        image.height = canvas.height;
        paintBackdrop(ctx, image.width, image.height);
        // The drawing buffer is only readable in the task that rendered it.
        ctx.drawImage(canvas, 0, 0);
      } finally {
        unfilteredTable?.dispose();
        renderer.setDrawingBufferSize(canvas.clientWidth, canvas.clientHeight, screenRatio);
        animateTable(0);
        renderer.render(scene, camera);
      }
      return canvasToPng(image);
    },
    dispose() {
      pose.current = fit ? null : controls.toJSON();
      observer.disconnect();
      for (const type of releaseEvents) document.removeEventListener(type, invalidate);
      canvas.removeEventListener('webglcontextlost', fail);
      controls.dispose();
      cancelAnimationFrame(frame);
      table?.dispose();
      renderer.dispose();
      // Strict Mode can immediately reattach the same canvas during development.
      queueMicrotask(() => {
        if (!canvas.isConnected) renderer.forceContextLoss();
      });
    },
  };
}
