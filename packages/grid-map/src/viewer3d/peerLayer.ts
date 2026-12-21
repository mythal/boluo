import { prepareCanvas } from '../editor/canvas';
import type { CellOutline } from '../editor/layout';
import { drawPeerCursors, type PeerCursor } from '../editor/render';
import type { Point } from '../model';
import type { CellShape } from './projection';

/** Other people's cursors, drawn flat over the scene so the name tags stay readable. */
export function createPeerLayer(
  canvas: HTMLCanvasElement,
  outlineOf: (cell: CellShape) => CellOutline | null,
) {
  let peers: readonly PeerCursor[] = [];
  let shapeOf: (cell: Point) => CellShape | undefined = () => undefined;
  let hasContent = false;

  function draw() {
    if (!peers.length && !hasContent) return;
    const { width, height } = canvas.parentElement!.getBoundingClientRect();
    const ctx = prepareCanvas(canvas, { width, height });
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    drawPeerCursors(ctx, width, height, peers, (cell) => {
      const shape = shapeOf(cell);
      return shape ? outlineOf(shape) : null;
    });
    hasContent = peers.length > 0;
  }

  return {
    draw,
    /** The cursors must be inside the map that `cells` describes. */
    setPeers(next: readonly PeerCursor[], cells: (cell: Point) => CellShape | undefined) {
      peers = next;
      shapeOf = cells;
      draw();
    },
  };
}
