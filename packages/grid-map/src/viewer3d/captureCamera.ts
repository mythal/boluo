import * as T from 'three';

const PADDING_RATIO = 0.03;

const contentBoundsInView = (content: T.Object3D, view: T.Matrix4): T.Box3 => {
  const bounds = new T.Box3();
  content.updateWorldMatrix(true, true);
  content.traverseVisible((object) => {
    if (!(object instanceof T.Mesh)) return;
    const mesh = object as T.Mesh;
    // Pieces move and bend with the camera, so cached boxes may be stale.
    mesh.geometry.computeBoundingBox();
    let box = mesh.geometry.boundingBox;
    if (mesh instanceof T.InstancedMesh) {
      mesh.computeBoundingBox();
      box = mesh.boundingBox;
    }
    if (box == null || box.isEmpty()) return;
    const toView = new T.Matrix4().multiplyMatrices(view, mesh.matrixWorld);
    bounds.union(box.clone().applyMatrix4(toView));
  });
  return bounds;
};

export interface Capture {
  readonly camera: T.OrthographicCamera;
  /** In CSS pixels, at the zoom of the source camera. */
  readonly width: number;
  readonly height: number;
}

/** Keeps the angle and zoom of `source`, but frames all of `content` wherever it was panned to. */
export const captureCamera = (source: T.OrthographicCamera, content: T.Object3D): Capture => {
  source.updateMatrixWorld();
  const { min, max } = contentBoundsInView(content, source.matrixWorldInverse);
  const padding = PADDING_RATIO * Math.max(max.x - min.x, max.y - min.y);
  const camera = new T.OrthographicCamera(
    min.x - padding,
    max.x + padding,
    max.y + padding,
    min.y - padding,
    -max.z - 1,
    -min.z + 1,
  );
  source.matrixWorld.decompose(camera.position, camera.quaternion, camera.scale);
  camera.updateMatrixWorld();
  return {
    camera,
    width: (camera.right - camera.left) * source.zoom,
    height: (camera.top - camera.bottom) * source.zoom,
  };
};
