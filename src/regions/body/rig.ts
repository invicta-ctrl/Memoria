// The monthly shape in 3D: figure.glb, its morph targets driven by the sliders. This module is only ever loaded with
// import(), when that section comes on screen, which keeps three and the model out of everything before it.
import { AmbientLight, Color, DirectionalLight, Mesh, MeshLambertMaterial, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import figureFile from '../../figure/figure.glb?url';
import { tokenRgb } from '../../core/theme';
import type { BodyMorph } from '../../core/types';
import { influence, REFERENCE_HEIGHT_CM } from './logic';

export interface RigState {
  morph: BodyMorph;
  heightCm: number;
}

export interface Rig {
  /** Call again after a theme change: the grey is read from the tokens each time. */
  update(state: RigState): void;
  /** Radians around the vertical axis; 0 faces the viewer. */
  turn(angle: number): void;
  dispose(): void;
}

export async function createRig(host: HTMLElement, onLost: () => void): Promise<Rig> {
  const { scene: model } = await new GLTFLoader().loadAsync(figureFile);
  const body = model.getObjectByProperty('isMesh', true) as Mesh;
  // The file carries no material to draw with; its colour attribute is data, not a colour.
  const skin = new MeshLambertMaterial();
  body.material = skin;

  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);

  const scene = new Scene();
  // The model stands from y = -0.82 to 0.89.
  const camera = new PerspectiveCamera(30, 1, 0.1, 20);
  camera.position.set(0, 0.035, 3.6);
  const sun = new DirectionalLight(undefined, 2);
  sun.position.set(1.5, 2, 2);
  // The camera carries no light, so the back is lit the same way by turning the figure, not the camera.
  scene.add(new AmbientLight(undefined, 1.5), sun, model);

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

  const grey = (name: `--${string}`) => {
    const { r, g, b } = tokenRgb(name);
    return new Color().setRGB(r, g, b, SRGBColorSpace);
  };

  return {
    update({ morph, heightCm }) {
      // A matte grey between the two themes' greys, so it stands out on a white card and on a dark one.
      skin.color.copy(grey('--surface-3').lerp(grey('--text-3'), 0.5));
      for (const key of Object.keys(morph) as (keyof BodyMorph)[]) body.morphTargetInfluences![body.morphTargetDictionary![key]!] = influence(morph[key]);
      model.scale.y = heightCm / REFERENCE_HEIGHT_CM;
      draw();
    },
    turn(angle) {
      model.rotation.y = angle;
      draw();
    },
    dispose() {
      resize.disconnect();
      canvas.removeEventListener('webglcontextlost', onLost);
      body.geometry.dispose();
      skin.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
