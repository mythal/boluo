import type * as T from 'three';
import { POSE_FPS } from '../cameraMotion';

/** Stepped pose time, return-to-rest fraction and accumulated settling. */
export type PropMotion = T.Uniform<T.Vector3>;

/** `body` moves `transformed`, and stands still while `time` and `settled` are zero. */
export const animateVertices =
  (attribute: string, body: string) => (material: T.Material, motion: PropMotion) => {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.propMotion = motion;
      shader.vertexShader = `
        uniform vec3 propMotion;
        attribute ${attribute};
        ${shader.vertexShader}
      `.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        {
          float time = propMotion.x;
          float rest = propMotion.y;
          float settled = propMotion.z;
          float frame = floor(time * ${POSE_FPS}.0 + 0.5);
          ${body}
        }
        `,
      );
    };
    // By default, three.js tells patched programs apart by the source of onBeforeCompile alone.
    material.customProgramCacheKey = () => attribute + body;
  };
