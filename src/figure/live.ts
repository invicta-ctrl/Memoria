// The live 3D figure: the model with its clips, our own studio light, and the worked muscles drawn in its skin.
// Only ever loaded with import(), which keeps three and the model out of every other screen.
import { AnimationMixer, Box3, Color, CylinderGeometry, DataTexture, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, NeutralToneMapping, PerspectiveCamera, PlaneGeometry, Quaternion, Scene, SRGBColorSpace, Vector3, WebGLRenderer, type AnimationAction, type AnimationClip, type BufferGeometry, type Material, type Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { tokenRgb } from '../core/theme';
import { MUSCLE_GROUPS } from '../core/types';
import file from './live.glb?url';
import type { Lit, View } from './layers';
import { MOTIONS, type MotionId, type Prop } from './motions';

export interface Live {
  /** Sets the motion, what is held and what is lit, and draws it. Returns whether there is a motion to play. */
  show(state: { motion: MotionId; props: readonly Prop[]; lit: Lit }): boolean;
  play(on: boolean): void;
  /** Turns to show this side. */
  face(side: View): void;
  turnBy(radians: number): void;
  /** Reads the colours again from the tokens. */
  recolour(): void;
  dispose(): void;
}

const FOV = 17;
const DRAG = 0.012;
const STEP = 1 / 60;

/** Fine grain on every surface, a rim of light at the edges, and on the skin the lit muscles. */
function patch(material: MeshStandardMaterial, uniforms: object, muscles: boolean) {
  material.customProgramCacheKey = () => `figure-${muscles}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const shared = `varying vec3 vRest;\n${muscles ? 'varying float vCover;\nvarying float vTone;\n' : ''}`;
    shader.vertexShader = `${shared}${muscles ? 'attribute vec4 muscle;\nuniform float uLit[12];\n' : ''}${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vRest = position;
      #ifdef USE_SKINNING
      vRest = (bindMatrix * vec4(position, 1.0)).xyz;
      #endif
      ${muscles ? `vTone = uLit[int(muscle.r * 16.0 + 0.5)];
      vCover = smoothstep(0.0, 0.45, muscle.g) * min(1.0, vTone * 1.35);` : ''}`,
    );
    shader.fragmentShader = `${shared}uniform vec3 uAccent;\nuniform vec3 uSoft;\nuniform vec3 uRim;
      float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1) * 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float noise(vec3 x) {
        vec3 i = floor(x), f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
          mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }\n${shader.fragmentShader}`
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float grain = noise(vRest * 190.0) - 0.5;
        diffuseColor.rgb *= 1.0 + grain * 0.22;
        ${muscles ? `float fibre = 0.5;
        #ifdef USE_AOMAP
        fibre = texture2D(aoMap, vAoMapUv).g;
        #endif
        float cover = clamp(vCover, 0.0, 1.0);
        // The most worked muscle is the full orange; one that helps is lighter and softer, never darker.
        vec3 worked = mix(uSoft, uAccent, smoothstep(0.55, 0.95, vTone));
        float strand = smoothstep(0.15, 0.85, fibre);
        diffuseColor.rgb = mix(diffuseColor.rgb, worked * (0.75 + 0.45 * strand), cover * 0.95);` : ''}`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + grain * 0.25, 0.0, 1.0);')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float edge = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
        // Stronger on the side the glow comes from, and on the cloth, so black shorts keep their shape.
        totalEmissiveRadiance += uRim * edge * smoothstep(0.1, 0.9, abs(normal.x) + 0.2 * normal.y) * (normal.x > 0.0 ? 1.0 : 0.6) * ${muscles ? '1.0' : '2.4'};
        ${muscles ? 'totalEmissiveRadiance += worked * cover * (0.06 + 0.24 * vTone * strand);' : ''}`,
      );
  };
}

/** A soft round patch under the feet. */
function shadow(): Mesh<PlaneGeometry, MeshBasicMaterial> {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i += 1) {
    const d = Math.hypot((i % size) / (size - 1) - 0.5, Math.floor(i / size) / (size - 1) - 0.5) * 2;
    data.fill(Math.round(255 * Math.max(0, 1 - d) ** 2), i * 4, i * 4 + 4);
  }
  const map = new DataTexture(data, size, size);
  map.needsUpdate = true;
  const floor = new Mesh(new PlaneGeometry(1, 0.7), new MeshBasicMaterial({ alphaMap: map, transparent: true, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2;
  return floor;
}

export async function createLive(host: HTMLElement, safe: HTMLElement, { onLost, onSide }: { onLost: () => void; onSide: (side: View | null) => void }): Promise<Live> {
  const gltf = await new GLTFLoader().loadAsync(file);
  const model = gltf.scene;
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = NeutralToneMapping;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);

  const lit = new Array<number>(12).fill(0);
  const target = [...lit];
  const uniforms = {
    uLit: { value: lit },
    uAccent: { value: new Color() },
    uSoft: { value: new Color() },
    uRim: { value: new Color() },
  };
  const skin = new MeshStandardMaterial({ roughness: 0.52 });
  const cloth = new MeshStandardMaterial({ roughness: 0.8 });
  const steel = new MeshStandardMaterial({ roughness: 0.3, metalness: 0.55 });
  const iron = new MeshStandardMaterial({ roughness: 0.55, metalness: 0.25 });
  patch(skin, uniforms, true);
  patch(cloth, uniforms, false);

  // The file's colour attribute is data: which muscle, and how deep inside it.
  model.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) return;
    // A skinned mesh leaves its first pose's bounds, so it would be dropped when a motion carries it elsewhere.
    mesh.frustumCulled = false;
    const own = mesh.material as MeshStandardMaterial;
    if (mesh.name.startsWith('shorts')) {
      cloth.side = own.side;
      mesh.material = cloth;
    } else {
      mesh.geometry.setAttribute('muscle', mesh.geometry.getAttribute('color'));
      skin.normalMap = own.normalMap;
      skin.aoMap = own.aoMap;
      mesh.material = skin;
    }
    own.dispose();
  });

  const bounds = new Box3().setFromObject(model, true);
  const height = bounds.max.y - bounds.min.y;
  model.position.y -= bounds.min.y;

  const scene = new Scene();
  const pivot = new Group();
  const floor = shadow();
  pivot.add(model);
  scene.add(pivot, floor);

  const sky = new HemisphereLight(undefined, undefined, 1.15);
  const key = new DirectionalLight(undefined, 1.7);
  key.position.set(1.5, 2.5, 3);
  const rims = [-1, 1].map((side) => {
    const light = new DirectionalLight(undefined, 2.6);
    light.position.set(side * 3, 1.5, -2);
    return light;
  });
  scene.add(sky, key, ...rims);

  const along = new CylinderGeometry(1, 1, 1, 20).rotateZ(Math.PI / 2);
  const hex = new CylinderGeometry(1, 1, 1, 6).rotateZ(Math.PI / 2);
  const part = (of: Group, geometry: BufferGeometry, material: Material, x: number, radius: number, length: number) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.x = x;
    mesh.scale.set(length, radius, radius);
    of.add(mesh);
  };
  // Both along x, held at their middle.
  const barbell = new Group();
  part(barbell, along, steel, 0, 0.014, 1.9);
  for (const side of [-1, 1]) {
    part(barbell, along, steel, side * 0.66, 0.032, 0.035);
    part(barbell, along, iron, side * 0.71, 0.2, 0.05);
    part(barbell, along, iron, side * 0.76, 0.15, 0.04);
  }
  const dumbbells = [new Group(), new Group()];
  for (const bell of dumbbells) {
    part(bell, along, steel, 0, 0.016, 0.16);
    for (const side of [-1, 1]) part(bell, hex, iron, side * 0.095, 0.062, 0.07);
  }
  pivot.add(barbell, ...dumbbells);
  // The grips' own x runs along the handle. GLTFLoader takes the dot out of a node's name.
  const grips = ['gripL', 'gripR'].map((name) => model.getObjectByName(name)).filter((g): g is Object3D => Boolean(g));
  const held: Vector3[] = [new Vector3(), new Vector3()];
  const X = new Vector3(1, 0, 0);
  let holding: readonly Prop[] = [];
  let motion: MotionId = 'stand';

  const place = () => {
    barbell.visible = grips.length === 2 && holding.includes('barbell');
    for (const bell of dumbbells) bell.visible = grips.length === 2 && holding.includes('dumbbells');
    if (grips.length !== 2) return;
    scene.updateMatrixWorld();
    grips.forEach((grip, i) => pivot.worldToLocal(grip.getWorldPosition(held[i]!)));
    const [left, right] = held as [Vector3, Vector3];
    barbell.position.addVectors(left, right).multiplyScalar(0.5);
    barbell.quaternion.setFromUnitVectors(X, left.clone().sub(right).normalize());
    const turnedBack = pivot.getWorldQuaternion(new Quaternion()).invert();
    dumbbells.forEach((bell, i) => {
      bell.position.copy(held[i]!);
      grips[i]!.getWorldQuaternion(bell.quaternion).premultiply(turnedBack);
    });
  };

  const mixer = new AnimationMixer(model);
  let action: AnimationAction | undefined;
  /** How far the body itself goes over a clip, as shares of its height. What it holds may run off the sides. */
  const reaches = new Map<AnimationClip, { bottom: number; top: number; across: number }>();
  const reach = (clip: AnimationClip) => {
    let found = reaches.get(clip);
    if (found) return found;
    const box = new Box3();
    const point = new Vector3();
    const facing = pivot.rotation.y;
    pivot.rotation.y = 0;
    for (let step = 0; step <= 8; step += 1) {
      mixer.setTime((clip.duration * step) / 8);
      scene.updateMatrixWorld();
      model.traverse((node) => {
        const mesh = node as Mesh;
        if (!mesh.isMesh) return;
        const count = mesh.geometry.getAttribute('position').count;
        // Every fifth point is enough to find the edges.
        for (let i = 0; i < count; i += 5) box.expandByPoint(mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld));
      });
    }
    pivot.rotation.y = facing;
    const { min, max } = box;
    // The wider of front and side, so that turning it cuts nothing off.
    found = { bottom: min.y / height, top: max.y / height, across: (2 * Math.max(-min.x, max.x, -min.z, max.z)) / height };
    reaches.set(clip, found);
    return found;
  };
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 60);
  const frame = () => {
    const [width, tall, safeWidth, safeTall] = [host.clientWidth, host.clientHeight, safe.clientWidth, safe.clientHeight];
    if (!width || !safeWidth || !safeTall) return;
    const still = MOTIONS[motion].frame;
    const real = action && reach(action.getClip());
    // Arm work keeps its crop at the thighs; the rest is what the body does over the whole clip.
    const bottom = real && still.bottom < 0.1 ? real.bottom - 0.005 : still.bottom;
    const top = real ? real.top + 0.035 : still.top;
    const across = real ? real.across : still.width;
    /** Pixels to a metre, as the still picture is scaled in figure.css. */
    const scale = Math.min(safeTall / ((top - bottom) * height), safeWidth / (across * height));
    const middle = ((top + bottom) / 2) * height - (tall - safeTall) / 2 / scale;
    renderer.setSize(width, tall, false);
    camera.aspect = width / tall;
    camera.position.set(0, middle, tall / scale / 2 / Math.tan((FOV * Math.PI) / 360));
    camera.updateProjectionMatrix();
  };

  let playing = false;
  let angle = 0;
  let turned = 0;
  let seen = true;
  let next = 0;
  let last = 0;

  // The loop runs only while something changes and can be seen; else one frame is drawn when asked for.
  const easing = () => angle !== turned || lit.some((value, i) => value !== target[i]);
  const ease = (from: number, to: number, share: number) => (Math.abs(to - from) < 0.004 ? to : from + (to - from) * share);
  const draw = (dt: number) => {
    const share = 1 - Math.exp(-dt * 10);
    turned = ease(turned, angle, share);
    for (let i = 0; i < lit.length; i += 1) lit[i] = ease(lit[i]!, target[i]!, share);
    pivot.rotation.y = turned;
    place();
    renderer.render(scene, camera);
  };
  const tick = (now: number) => {
    next = 0;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : STEP;
    last = now;
    if (playing) mixer.update(dt);
    draw(dt);
    if (playing && action || easing()) wake();
    else last = 0;
  };
  const wake = () => {
    if (!next && seen && !document.hidden) next = requestAnimationFrame(tick);
  };
  const sleep = () => {
    cancelAnimationFrame(next);
    next = last = 0;
  };

  const view = new IntersectionObserver(([entry]) => {
    seen = entry!.isIntersecting;
    if (seen) wake();
    else sleep();
  });
  view.observe(host);
  const hidden = () => (document.hidden ? sleep() : wake());
  document.addEventListener('visibilitychange', hidden);
  const resize = new ResizeObserver(() => {
    frame();
    wake();
  });
  resize.observe(host);
  resize.observe(safe);
  canvas.addEventListener('webglcontextlost', onLost);

  // A sideways drag turns the figure; an upright swipe scrolls the page (touch-action in figure.css).
  let from: number | null = null;
  const sideOf = (radians: number): View | null => {
    const halves = radians / Math.PI;
    return Math.abs(halves - Math.round(halves)) > 0.01 ? null : Math.round(halves) % 2 ? 'back' : 'front';
  };
  const turnTo = (radians: number) => {
    angle = radians;
    onSide(sideOf(angle));
    wake();
  };
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button) return;
    from = event.clientX;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (from === null) return;
    turned += (event.clientX - from) * DRAG;
    from = event.clientX;
    turnTo(turned);
  });
  for (const name of ['pointerup', 'pointercancel']) canvas.addEventListener(name, () => (from = null));

  const colour = (name: `--${string}`) => {
    const { r, g, b } = tokenRgb(name);
    return new Color().setRGB(r, g, b, SRGBColorSpace);
  };
  const recolour = () => {
    const dark = document.documentElement.dataset.theme !== 'light';
    // A matte grey between the two themes' greys, so it stands out on a light page and on a dark one.
    skin.color.copy(colour('--text-3').lerp(colour('--surface-3'), dark ? 0.3 : 0.12));
    // Black shorts: the darkest neutral of the theme.
    cloth.color.copy(colour(dark ? '--bg' : '--text'));
    steel.color.copy(colour('--text-3'));
    iron.color.copy(colour(dark ? '--surface-3' : '--text-2'));
    uniforms.uAccent.value.copy(colour('--accent'));
    uniforms.uSoft.value.copy(colour('--accent').lerp(colour('--accent-2'), 0.75));
    // The studio around it: white in light, a warm light from behind in dark.
    const white = colour(dark ? '--text' : '--surface-1');
    // Golden, not the muscles' orange, so that nothing but a worked muscle reads as lit.
    const warm = dark ? colour('--accent-2').lerp(white, 0.25) : white;
    uniforms.uRim.value.copy(warm).multiplyScalar(dark ? 0.42 : 0.4);
    key.color.copy(white);
    sky.color.copy(white);
    sky.groundColor.copy(colour(dark ? '--surface-2' : '--text-3'));
    for (const light of rims) light.color.copy(warm);
    // The right rim is the glow's side (figure.css).
    rims[1]!.intensity = dark ? 3.4 : 2.6;
    floor.material.color.copy(cloth.color);
    floor.material.opacity = dark ? 0.7 : 0.35;
    wake();
  };
  recolour();

  let drawn = false;
  return {
    show(state) {
      // A motion the file does not have yet stands empty-handed: a bar between hanging hands would cut through the hips.
      holding = gltf.animations.some((c) => c.name === state.motion) ? state.props : [];
      for (let i = 0; i < MUSCLE_GROUPS.length; i += 1) target[i + 1] = state.lit[MUSCLE_GROUPS[i]!] ?? 0;
      if (!drawn || motion !== state.motion) {
        motion = state.motion;
        mixer.stopAllAction();
        const clip = gltf.animations.find((c) => c.name === motion) ?? gltf.animations.find((c) => c.name === 'stand');
        action = clip && mixer.clipAction(clip).play();
        frame();
        // At rest it holds the middle of the repetition, where the movement shows most.
        mixer.setTime(!playing && clip && clip.name !== 'stand' ? clip.duration / 2 : 0);
      }
      // The first frame is drawn here and now, so the still picture can give way to it without a blank.
      if (!drawn) {
        drawn = true;
        for (let i = 0; i < lit.length; i += 1) lit[i] = target[i]!;
        turned = angle;
        draw(0);
      }
      wake();
      return action !== undefined && action.getClip().name !== 'stand';
    },
    play(on) {
      playing = on;
      wake();
    },
    face(side) {
      // The shortest way round.
      const to = side === 'back' ? Math.PI : 0;
      const nearest = to + Math.round((angle - to) / (2 * Math.PI)) * 2 * Math.PI;
      if (nearest === angle) return;
      angle = nearest;
      if (!drawn) turned = angle;
      wake();
    },
    turnBy(radians) {
      turnTo(angle + radians);
    },
    recolour,
    dispose() {
      sleep();
      view.disconnect();
      resize.disconnect();
      document.removeEventListener('visibilitychange', hidden);
      canvas.removeEventListener('webglcontextlost', onLost);
      scene.traverse((node) => (node as Mesh).geometry?.dispose());
      for (const material of [skin, cloth, steel, iron, floor.material]) material.dispose();
      for (const map of [floor.material.alphaMap, skin.normalMap, skin.aoMap]) map?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
