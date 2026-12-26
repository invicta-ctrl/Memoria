// The 3D stage: the avatar on its light, with the area pieces floating around it. Loaded with import() after the first
// screen, which keeps three out of the first load.
import { AdditiveBlending, AnimationMixer, Box3, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Clock, DirectionalLight, Group, HemisphereLight, LoopOnce, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Points, PointsMaterial, Raycaster, RingGeometry, Scene, SRGBColorSpace, Vector2, WebGLRenderer, type AnimationAction, type Texture } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Look, RegionId } from '../core/types';
import hoodie from './hoodie.glb?url';
import { createPiece, token } from './pieces';
import suit from './suit.glb?url';
import tee from './tee.glb?url';

const FILES: Record<Look['outfit'], string> = { hoodie, tee, suit };

/** Which token colors each named material of the three characters. Anything not listed is skin. */
const PAINT: Record<string, (look: Look) => `--${string}`> = {
  Hair: (l) => `--look-hair-${l.hair}`,
  Eyebrows: (l) => `--look-hair-${l.hair}`,
  Eye: () => '--look-night',
  Purple: (l) => `--look-${l.cloth}`,
  LightBrown: (l) => `--look-${l.cloth}`,
  Suit: (l) => `--look-${l.cloth}`,
  Red_Dark: (l) => `--look-${l.cloth}`,
  Tie: () => '--look-ember',
  LightBlue: () => '--look-denim',
  Black: () => '--look-night',
  White: () => '--look-snow',
};

/** Side (-1 to 1 of the half width), height, depth and size of each piece around a figure 1.8 high. */
const PLACES: Record<RegionId, [number, number, number, number]> = {
  mind: [-0.66, 1.78, -0.25, 0.21],
  pulse: [0.7, 1.52, 0.1, 0.16],
  notes: [-0.74, 1.2, 0.2, 0.17],
  focus: [0.74, 1.02, -0.2, 0.18],
  body: [-0.68, 0.62, -0.1, 0.19],
  network: [0.68, 0.48, 0.25, 0.17],
  rhythm: [0.5, 1.95, -0.4, 0.16],
};

export interface StageOptions {
  look: Look;
  /** The area pieces. Without them the figure stands alone. */
  pieces: boolean;
  /** False under reduced motion: the scene is drawn still, and only turns by hand. */
  motion: boolean;
  onReady: () => void;
  onLost: () => void;
  onPick?: (area: RegionId) => void;
}

export interface Stage {
  dress(look: Look): void;
  dispose(): void;
}

const FRAME = 1000 / 30;

/** A soft round light, white in the middle, tinted by the material. */
function glowTexture(): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(128, 128);
  for (let i = 0; i < 128 * 128; i += 1) {
    const d = Math.hypot((i % 128) - 63.5, Math.floor(i / 128) - 63.5) / 63.5;
    image.data.fill(255, i * 4, i * 4 + 3);
    image.data[i * 4 + 3] = 255 * Math.max(0, 1 - d) ** 2;
  }
  context.putImageData(image, 0, 0);
  return new CanvasTexture(canvas);
}

export function createStage(host: HTMLElement, { look, pieces, motion, onReady, onLost, onPick }: StageOptions): Stage {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(24, 1, 0.1, 30);
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.04);
  room.dispose();
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.45;

  const glowA = token('--glow-a');
  const glowB = token('--glow-b');
  const key = new DirectionalLight(token('--look-snow'), 2.1);
  key.position.set(1.2, 2.6, 3.4);
  const rimA = new DirectionalLight(glowA, 5);
  rimA.position.set(-2.4, 2, -2);
  const rimB = new DirectionalLight(glowB, 3.4);
  rimB.position.set(2.6, 1.4, -1.8);
  scene.add(key, rimA, rimB, new HemisphereLight(glowA, glowB, 0.5));

  const glow = glowTexture();
  const light = (color: typeof glowA, opacity: number) => new MeshBasicMaterial({ map: glow, color, opacity, transparent: true, depthWrite: false, blending: AdditiveBlending });
  const halo = new Mesh(new PlaneGeometry(3.2, 3.6), light(glowA, 0.55));
  halo.position.set(0, 1.05, -1.4);
  const pool = new Mesh(new PlaneGeometry(2.5, 2.5), light(glowA, 0.9));
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.004;
  const disc = new Mesh(new CircleGeometry(0.56, 64), new MeshStandardMaterial({ color: token('--surface-1'), roughness: 0.35, metalness: 0.5 }));
  disc.rotation.x = -Math.PI / 2;
  const ring = new Mesh(new RingGeometry(0.565, 0.585, 96), new MeshBasicMaterial({ color: glowA.clone().multiplyScalar(1.8) }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.006;
  const outer = new Mesh(new RingGeometry(0.72, 0.727, 96), new MeshBasicMaterial({ color: glowB, transparent: true, opacity: 0.6 }));
  outer.rotation.x = -Math.PI / 2;
  scene.add(halo, disc, pool, ring, outer);

  const dust = new BufferGeometry();
  const spots = new Float32Array(70 * 3);
  // Spread by the golden angle, so the same dust hangs there each time.
  for (let i = 0; i < 70; i += 1) spots.set([Math.cos(i * 2.4) * (0.5 + (i % 9) / 8), ((i * 37) % 70) / 30, Math.sin(i * 2.4) * 0.8 - 0.5], i * 3);
  dust.setAttribute('position', new BufferAttribute(spots, 3));
  const specks = new Points(dust, new PointsMaterial({ size: 0.022, map: glow, color: token('--look-snow'), transparent: true, opacity: 0.7, depthWrite: false, blending: AdditiveBlending }));
  scene.add(specks);

  const floating = pieces ? (Object.keys(PLACES) as RegionId[]).map((area) => {
    const piece = createPiece(area);
    piece.scale.setScalar(PLACES[area][3]);
    piece.userData.area = area;
    scene.add(piece);
    return piece;
  }) : [];

  const figure = new Group();
  scene.add(figure);
  let mixer: AnimationMixer | null = null;
  let current = look;
  let shown: Look['outfit'] | null = null;
  let gone = false;
  let turn = 0;

  const paint = () => figure.traverse((o) => {
    const material = (o as Mesh).material as MeshStandardMaterial | undefined;
    if (material) material.color.copy(token((PAINT[material.name] ?? ((l: Look) => `--look-skin-${l.skin}` as const))(current)));
  });

  const free = (root: Object3D) => root.traverse((o) => {
    const { geometry, material } = o as Mesh;
    geometry?.dispose();
    for (const m of [material].flat()) (m as MeshStandardMaterial | undefined)?.dispose();
  });

  async function wear(outfit: Look['outfit']) {
    const file = await new GLTFLoader().loadAsync(FILES[outfit]);
    // Dressed again, or closed, while the file was on its way.
    if (gone || current.outfit !== outfit) return free(file.scene);
    free(figure);
    figure.clear();
    shown = outfit;
    file.scene.traverse((o) => {
      // Their boxes are measured in the pose they were made in, so they would be hidden too early.
      o.frustumCulled = false;
      const material = (o as Mesh).material as MeshStandardMaterial | undefined;
      if (material) Object.assign(material, { roughness: material.name === 'Eye' ? 0.2 : 0.72, metalness: 0 });
    });
    figure.add(file.scene);
    mixer = new AnimationMixer(file.scene);
    const clip = (name: string) => mixer!.clipAction(file.animations.find((a) => a.name.endsWith(name))!);
    const idle = clip('Idle_Neutral').play();
    mixer.update(0);
    // Every outfit stands 1.8 high.
    figure.scale.setScalar(1);
    file.scene.updateMatrixWorld(true);
    const box = new Box3().setFromObject(file.scene, true);
    figure.scale.setScalar(1.8 / (box.max.y - box.min.y));
    file.scene.position.y = -box.min.y;
    paint();
    if (motion) hello(clip('Wave'), idle);
    draw();
    onReady();
  }

  /** One wave, then back to standing. */
  function hello(wave: AnimationAction, idle: AnimationAction) {
    wave.setLoop(LoopOnce, 1).reset().play();
    idle.crossFadeTo(wave, 0.25, false);
    mixer!.addEventListener('finished', () => {
      idle.reset().play();
      wave.crossFadeTo(idle, 0.4, false);
    });
  }

  let half = 1;
  const place = (time: number) => {
    figure.rotation.y = turn;
    floating.forEach((piece, i) => {
      const [x, y, z] = PLACES[piece.userData.area as RegionId];
      piece.position.set(x * half, y + Math.sin(time * 0.9 + i * 1.7) * 0.035, z);
      piece.rotation.set(0.12 + Math.sin(time * 0.6 + i) * 0.1, -x * 0.5 + Math.sin(time * 0.5 + i * 2.1) * 0.35, Math.sin(time * 0.4 + i) * 0.06);
    });
    specks.rotation.y = time * 0.03;
  };
  const clock = new Clock(false);
  let time = 0;
  const draw = () => {
    place(time);
    renderer.render(scene, camera);
  };

  // Moving costs battery, so it runs at 30 frames a second, only while it can be seen, and not at all where a frame
  // takes too long to draw.
  let frame = 0;
  let last = 0;
  let seen = true;
  let slow = 0;
  const step = (now: number) => {
    frame = requestAnimationFrame(step);
    if (now - last < FRAME - 4) return;
    last = now;
    const delta = Math.min(clock.getDelta(), 0.1);
    const before = performance.now();
    time += delta;
    mixer?.update(delta);
    draw();
    slow = performance.now() - before > 40 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 8) still();
  };
  const still = () => {
    motion = false;
    run();
  };
  const run = () => {
    const on = motion && seen && !document.hidden && !gone;
    if (on === clock.running) return;
    if (on) {
      clock.start();
      frame = requestAnimationFrame(step);
    } else {
      clock.stop();
      cancelAnimationFrame(frame);
    }
  };

  const resize = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Tall enough for the figure and what floats over its head; wide enough for the pieces beside it.
    const tall = pieces ? 2.42 : 2.3;
    const distance = Math.max(tall, (pieces ? 1.72 : 1.1) / camera.aspect) / 2 / Math.tan((camera.fov * Math.PI) / 360);
    half = Math.min(1.15, (distance * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect));
    camera.position.set(0, 1.28, distance);
    camera.lookAt(0, pieces ? 1.04 : 0.88, 0);
    camera.updateProjectionMatrix();
    draw();
  });
  resize.observe(host);
  const watch = new IntersectionObserver(([entry]) => {
    seen = entry?.isIntersecting ?? true;
    run();
  });
  watch.observe(host);
  document.addEventListener('visibilitychange', run);

  // A sideways drag turns the figure; a tap on a piece opens its area. The page still scrolls (touch-action in the styles).
  let from: { x: number; y: number; turn: number } | null = null;
  const down = (event: PointerEvent) => { from = { x: event.clientX, y: event.clientY, turn }; };
  const move = (event: PointerEvent) => {
    if (!from) return;
    turn = from.turn + (event.clientX - from.x) * 0.012;
    if (!clock.running) draw();
  };
  const cancel = () => { from = null; };
  const up = (event: PointerEvent) => {
    const tap = from && Math.hypot(event.clientX - from.x, event.clientY - from.y) < 8;
    cancel();
    if (!tap || !onPick) return;
    const box = canvas.getBoundingClientRect();
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2), camera);
    let hit: Object3D | null = ray.intersectObjects(floating, true)[0]?.object ?? null;
    while (hit && !hit.userData.area) hit = hit.parent;
    if (hit) onPick(hit.userData.area as RegionId);
  };
  canvas.addEventListener('pointerdown', down);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  canvas.addEventListener('webglcontextlost', onLost);

  // Without the file, offline before its first use, the still picture stays.
  void wear(look.outfit).catch(() => undefined);
  run();

  return {
    dress(next) {
      current = next;
      if (next.outfit !== shown) void wear(next.outfit).catch(() => undefined);
      else {
        paint();
        draw();
      }
    },
    dispose() {
      gone = true;
      run();
      resize.disconnect();
      watch.disconnect();
      document.removeEventListener('visibilitychange', run);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      canvas.removeEventListener('webglcontextlost', onLost);
      free(scene);
      glow.dispose();
      environment.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
