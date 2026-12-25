// The three.js view of the figure. This module is only ever loaded with import(), when the 3D tab opens,
// which keeps three out of the first load.
import { AmbientLight, DirectionalLight, Group, Mesh, MeshLambertMaterial, PerspectiveCamera, Scene, SphereGeometry, SRGBColorSpace, WebGLRenderer } from 'three';
import { tokenRgb } from '../../core/theme';
import type { BodyMorph, MuscleGroup } from '../../core/types';
import { morphPart, PARTS, REFERENCE_HEIGHT_CM } from './figure';

export interface RigState {
  /** 0 to 4 per muscle, for the --heat-* ramp. */
  levels: Record<MuscleGroup, number>;
  morph: BodyMorph;
  heightCm: number;
}

export interface Rig {
  /** Call again after a theme change: colors are read from the tokens each time. */
  update(state: RigState): void;
  /** Radians around the vertical axis; 0 faces the viewer. */
  turn(angle: number): void;
  dispose(): void;
}

export function createRig(host: HTMLElement, onLost: () => void): Rig {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.1, 20);
  camera.position.set(0, 0.95, 3.9);
  camera.lookAt(0, 0.95, 0);
  const sun = new DirectionalLight(undefined, 1.4);
  sun.position.set(1.5, 2, 3);
  // The camera carries no light, so the back is lit the same way by turning the figure, not the camera.
  scene.add(new AmbientLight(undefined, 2), sun);

  const figure = new Group();
  scene.add(figure);
  const sphere = new SphereGeometry(1, 24, 18);
  const meshes = PARTS.map((part) => {
    const mesh = new Mesh(sphere, new MeshLambertMaterial());
    mesh.position.set(part.x, part.y, part.z);
    mesh.scale.set(part.rx, part.ry, part.rz);
    figure.add(mesh);
    return mesh;
  });

  // Drawn on demand only: nothing moves unless the person moves it, so reduced motion needs no special case.
  const draw = () => renderer.render(scene, camera);
  const resize = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    draw();
  });
  resize.observe(host);
  canvas.addEventListener('webglcontextlost', onLost);

  return {
    update({ levels, morph, heightCm }) {
      const colors = new Map<string, ReturnType<typeof tokenRgb>>();
      const color = (name: `--${string}`) => colors.get(name) ?? colors.set(name, tokenRgb(name)).get(name)!;
      PARTS.forEach((part, i) => {
        const mesh = meshes[i]!;
        const { r, g, b } = color(part.muscle ? `--heat-${levels[part.muscle]}` : '--surface-3');
        mesh.material.color.setRGB(r, g, b, SRGBColorSpace);
        const shape = morphPart(part, morph);
        mesh.position.x = shape.x;
        mesh.scale.set(shape.rx, part.ry, shape.rz);
      });
      figure.scale.y = heightCm / REFERENCE_HEIGHT_CM;
      draw();
    },
    turn(angle) {
      figure.rotation.y = angle;
      draw();
    },
    dispose() {
      resize.disconnect();
      canvas.removeEventListener('webglcontextlost', onLost);
      sphere.dispose();
      for (const mesh of meshes) mesh.material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
