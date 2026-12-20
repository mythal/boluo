import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { captureCamera } from './captureCamera';

const sourceCamera = (zoom: number, panX = 0) => {
  const camera = new T.OrthographicCamera(-100, 100, 100, -100, 0.1, 800);
  camera.position.set(20 + panX, 30, 40);
  camera.lookAt(panX, 0, 0);
  camera.zoom = zoom;
  camera.updateProjectionMatrix();
  return camera;
};

const board = () => new T.Mesh(new T.BoxGeometry(18, 1, 14));

const corners = [-9, 9].flatMap((x) =>
  [-0.5, 0.5].flatMap((y) => [-7, 7].map((z) => new T.Vector3(x, y, z))),
);

test('a capture holds all of the content, even when it is panned out of view', () => {
  const { camera } = captureCamera(sourceCamera(40, 500), board());
  for (const corner of corners) {
    const { x, y, z } = corner.clone().project(camera);
    assert.ok(Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) < 1);
  }
});

test('a capture keeps the angle and scale of the camera', () => {
  const source = sourceCamera(40);
  const { camera, width } = captureCamera(source, board());
  assert.ok(camera.quaternion.angleTo(source.quaternion) < 1e-6);
  const [a, b] = [corners[0]!, corners[7]!];
  const distance = (view: T.Camera, size: number) =>
    ((b.clone().project(view).x - a.clone().project(view).x) * size) / 2;
  assert.ok(Math.abs(distance(camera, width) - distance(source, 200)) < 1e-6);
});

test('a capture includes every instance', () => {
  const mesh = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), undefined, 2);
  mesh.setMatrixAt(0, new T.Matrix4());
  mesh.setMatrixAt(1, new T.Matrix4().makeTranslation(30, 0, 0));
  const { camera } = captureCamera(sourceCamera(40), mesh);
  assert.ok(Math.abs(new T.Vector3(30, 0, 0).project(camera).x) < 1);
});
