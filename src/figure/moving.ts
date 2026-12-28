// The body in motion: front and back side by side with the worked muscles lit, or running. One renderer for the whole
// app, moved to whichever card shows it. Only ever loaded with import(), so three and the model stay out of every first
// load. The model and its light come from the live figure; the run is worked out here, joint by joint.
import {
  AnimationMixer, CanvasTexture, Color, DirectionalLight, Group, HemisphereLight, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, NeutralToneMapping, PerspectiveCamera,
  PlaneGeometry, Quaternion, Scene, SRGBColorSpace, TextureLoader, Vector2, Vector3, WebGLRenderer, type Bone, type IUniform, type Object3D, type SkinnedMesh,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { tokenRgb } from '../core/theme';
import { MUSCLE_GROUPS, type MuscleGroup } from '../core/types';
import type { Lit } from './layers';
import file from './live.glb?url';

export type Motion = 'pair' | 'run';
/** Where a muscle is on the canvas, in pixels, or null when it is not to be seen. */
export type Find = (muscle: MuscleGroup) => { x: number; y: number } | null;
export interface Moving {
  /** Moves the body into a box. null takes it off the page. */
  show(host: HTMLElement | null, motion: Motion, onFrame?: (find: Find) => void): void;
  light(lit: Lit): void;
  play(on: boolean): void;
  /** After a theme change: the colours are read from the tokens each time. */
  recolour(): void;
}

const FOV = 15;
const TAU = Math.PI * 2;
const rad = Math.PI / 180;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const token = (name: `--${string}`) => { const { r, g, b } = tokenRgb(name); return new Color().setRGB(r, g, b, SRGBColorSpace); };

/** Teaches the plain material which muscle each point belongs to, how strongly it is lit, its grain and its bright edge. */
function patch(material: MeshStandardMaterial, uniforms: Record<string, IUniform>, skin: boolean): void {
  material.customProgramCacheKey = () => `memoria-${skin}`;
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    const shared = `varying vec3 vRest;\n${skin ? 'varying float vCover;\nvarying float vTone;\n' : ''}`;
    s.vertexShader = `${shared}${skin ? 'attribute vec4 muscle;\nuniform float uLit[12];\n' : ''}${s.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vRest = (bindMatrix * vec4(position, 1.0)).xyz;
      ${skin ? 'vTone = uLit[int(muscle.r * 16.0 + 0.5)]; vCover = smoothstep(0.0, 0.45, muscle.g) * min(1.0, vTone * 1.35);' : ''}`);
    s.fragmentShader = `${shared}uniform vec3 uAccent;\nuniform vec3 uSoft;\nuniform vec3 uRim;
uniform vec2 uCloth;
uniform vec3 uShorts;
      float hsh(vec3 p){p=fract(p*0.3183099+0.1)*17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
      float nse(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.0-2.0*f);
        return mix(mix(mix(hsh(i),hsh(i+vec3(1,0,0)),f.x),mix(hsh(i+vec3(0,1,0)),hsh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hsh(i+vec3(0,0,1)),hsh(i+vec3(1,0,1)),f.x),mix(hsh(i+vec3(0,1,1)),hsh(i+vec3(1,1,1)),f.x),f.y),f.z);}
      ${s.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>
        float grain = nse(vRest * 190.0) - 0.5;
        diffuseColor.rgb *= 1.0 + grain * 0.18;
        ${skin ? `float fibre = 0.5;
        #ifdef USE_AOMAP
        fibre = texture2D(aoMap, vAoMapUv).g;
        #endif
        float cover = clamp(vCover, 0.0, 1.0);
        vec3 worked = mix(uSoft, uAccent, smoothstep(0.55, 0.95, vTone));
        float strand = smoothstep(0.15, 0.85, fibre);
        // The skin under the shorts takes their colour, so a raised thigh never shows through the cloth.
        float under = smoothstep(uCloth.x, uCloth.x + 0.012, vRest.y) * (1.0 - smoothstep(uCloth.y - 0.012, uCloth.y, vRest.y)) * step(abs(vRest.x), 0.3);
        cover *= 1.0 - under;
        diffuseColor.rgb = mix(mix(diffuseColor.rgb, worked * (0.75 + 0.45 * strand), cover * 0.95), uShorts, under);` : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        ${skin ? 'roughnessFactor = mix(roughnessFactor, 1.0, under);' : ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        ${skin ? '' : 'float under = 0.0;'}
        float edge = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
        totalEmissiveRadiance += (1.0 - under) * uRim * edge * smoothstep(0.1, 0.9, abs(normal.x) + 0.2 * normal.y) * (normal.x > 0.0 ? 1.0 : 0.6) * ${skin ? '1.0' : '0.9'};
        ${skin ? 'totalEmissiveRadiance += worked * cover * (0.06 + 0.24 * vTone * strand);' : ''}`);
    if (skin) s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.specularColor *= 1.0 - under;');
  };
}

/** The run: joint angles over one stride, in degrees, from the moment the left foot lands. */
type Key = [at: number, angle: number];
const HIP: Key[] = [[0, 30], [0.14, 16], [0.30, -10], [0.40, -14], [0.52, 4], [0.66, 38], [0.78, 56], [0.90, 44]];
const KNEE: Key[] = [[0, 14], [0.13, 38], [0.28, 20], [0.36, 20], [0.50, 78], [0.61, 108], [0.74, 88], [0.88, 28]];
const FOOT: Key[] = [[0, 6], [0.14, 20], [0.28, -2], [0.37, -24], [0.52, -16], [0.72, 2], [0.90, 8]];
/** A smooth, repeating curve through keys that stand unevenly (Catmull-Rom). */
function wave(keys: Key[], p: number): number {
  p = ((p % 1) + 1) % 1;
  const n = keys.length;
  let i = n - 1;
  for (let k = 0; k < n; k++) if (keys[k]![0] <= p) i = k;
  const at = (k: number): Key => { const w = Math.floor(k / n); const [x, y] = keys[k - w * n]!; return [x + w, y]; };
  if (p < keys[0]![0]) i = -1;
  const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
  const h = p2[0] - p1[0], t = (p - p1[0]) / h;
  const m1 = (p2[1] - p0[1]) / (p2[0] - p0[0]) * h, m2 = (p3[1] - p1[1]) / (p3[0] - p1[0]) * h;
  return (2 * t ** 3 - 3 * t * t + 1) * p1[1] + (t ** 3 - 2 * t * t + t) * m1 + (3 * t * t - 2 * t ** 3) * p2[1] + (t ** 3 - t * t) * m2;
}
const frameOf = (d: Vector3, h: Vector3) => { const a = d.clone().normalize(); const b = h.clone().addScaledVector(a, -h.dot(a)).normalize(); return new Matrix4().makeBasis(a, b, a.clone().cross(b)); };
/** The turn that takes one direction and its hinge to another direction and hinge. */
const align = (d0: Vector3, h0: Vector3, d1: Vector3, h1: Vector3) => new Quaternion().setFromRotationMatrix(frameOf(d1, h1).multiply(frameOf(d0, h0).transpose()));
const about = (axis: Vector3, deg: number) => new Quaternion().setFromAxisAngle(axis, deg * rad);
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);

/** Poses the skeleton for any moment of the stride. */
function runner(joints: Record<string, Bone>, meshes: SkinnedMesh[], fists: Record<string, Quaternion>): (phase: number) => void {
  const bone = (name: string) => joints[name]!;
  const rest: Record<string, Vector3> = {};
  const turned = new Map<Object3D, Quaternion>();
  bone('hips').updateWorldMatrix(true, true);
  // The clips never start before this is read, so every joint is still at rest.
  for (const [k, b] of Object.entries(joints)) rest[k] = b.getWorldPosition(new Vector3());
  const hipY = bone('hips').position.y;
  const parentTurn = (b: Bone) => (b.parent && turned.get(b.parent)) ?? new Quaternion();
  /** Gives a joint the turn it should have in the world. */
  const put = (name: string, world: Quaternion) => {
    const b = bone(name);
    b.quaternion.copy(parentTurn(b).clone().invert().multiply(world));
    turned.set(b, world);
  };
  /** Leaves a joint as it is and notes where that puts it. */
  const same = (name: string) => { const b = bone(name); turned.set(b, parentTurn(b).clone().multiply(b.quaternion)); };
  function pose(p: number) {
    for (const [k, q] of Object.entries(fists)) bone(k).quaternion.copy(q);
    const s = Math.sin(TAU * p), c = Math.cos(TAU * (p - 0.8));
    const pelvis = about(Y, -7 * c).multiply(about(X, 9)).multiply(about(Z, 3 * Math.sin(TAU * (p - 0.02))));
    put('hips', pelvis);
    put('spine', about(Y, -1 * c).multiply(about(X, 9)));
    put('chest', about(Y, 9 * c).multiply(about(X, 14)).multiply(about(Z, -1.5 * s)));
    put('neck', about(Y, 3 * c).multiply(about(X, 7)));
    put('head', about(X, 1));
    for (const [S, sg, q] of [['L', 1, p], ['R', -1, p + 0.5]] as const) {
      const hip = wave(HIP, q), knee = wave(KNEE, q), foot = wave(FOOT, q);
      const dir = (a: number, out: number) => V(sg * Math.sin(out * rad), -Math.cos(a * rad), Math.sin(a * rad)).normalize();
      const u0 = rest[`shin${S}`]!.clone().sub(rest[`thigh${S}`]!), l0 = rest[`foot${S}`]!.clone().sub(rest[`shin${S}`]!);
      put(`thigh${S}`, align(u0, X, dir(hip, -1.5), X));
      put(`shin${S}`, align(l0, X, dir(hip - knee, -2), X));
      put(`foot${S}`, about(X, -(hip - knee) - foot).multiply(about(Y, sg * -4)));
      // The arm goes with the other leg.
      const swing = -10 + 34 * Math.cos(TAU * (q + 0.5 - 0.8));
      const bend = 92 + 10 * Math.cos(TAU * (q + 0.5 - 0.8));
      const chest = turned.get(bone('chest'))!;
      put(`clavicle${S}`, chest.clone().multiply(about(Y, sg * -5 * Math.cos(TAU * (q + 0.5 - 0.8)))));
      const a0 = rest[`forearm${S}`]!.clone().sub(rest[`upperarm${S}`]!), f0 = rest[`hand${S}`]!.clone().sub(rest[`forearm${S}`]!);
      const up = V(sg * Math.sin(16 * rad), -Math.cos(swing * rad), Math.sin(swing * rad)).normalize();
      const fore = V(-sg * (0.18 + 0.16 * Math.cos(TAU * (q + 0.5 - 0.8))), -Math.cos((swing + bend) * rad), Math.sin((swing + bend) * rad)).normalize();
      const h0 = a0.clone().cross(f0), h1 = up.clone().cross(fore);
      const lean = about(Y, 6 * c).multiply(about(X, 8));
      put(`upperarm${S}`, lean.clone().multiply(align(a0, h0, up, h1)));
      same(`upperarm2${S}`); same(`deltoid${S}`);
      put(`forearm${S}`, lean.clone().multiply(align(f0, h0, fore, h1)));
      same(`twist${S}`); same(`hand${S}`);
      const w = (k: string, v: number) => meshes.forEach((m) => { const i = m.morphTargetDictionary?.[`${k}.${S}`]; if (i !== undefined) m.morphTargetInfluences![i] = v; });
      w('hip', clamp((hip - 3) / 93)); w('knee', clamp((knee - 15) / 105)); w('elbow', clamp((bend - 25) / 111)); w('shoulder', 0);
    }
  }
  // How high the hips ride: the lower foot on the ground in stance, a short flight between.
  const N = 48;
  const low: number[] = [];
  for (let i = 0; i < N; i++) {
    pose(i / N); bone('hips').position.y = hipY; bone('hips').updateWorldMatrix(true, true);
    low.push(Math.min(...['L', 'R'].map((S) => { const m = bone(`foot${S}`).matrixWorld; return Math.min(V(0, -0.075, -0.05).applyMatrix4(m).y, V(0, -0.075, 0.15).applyMatrix4(m).y); })));
  }
  let lift = low.map((v, i) => { const h = ((i / N) * 2) % 1; return -v + (h > 0.72 ? 0.055 * Math.sin(Math.PI * (h - 0.72) / 0.28) : 0); });
  for (let k = 0; k < 3; k++) lift = lift.map((v, i, all) => (all[(i + N - 1) % N]! + 2 * v + all[(i + 1) % N]!) / 4);
  return (p) => {
    pose(p);
    const f = (((p % 1) + 1) % 1) * N, i = Math.floor(f);
    bone('hips').position.y = hipY + lift[i % N]! + (lift[(i + 1) % N]! - lift[i % N]!) * (f - i);
  };
}


async function create(): Promise<Moving> {
  const loader = new GLTFLoader();
  // Decoded as plain pictures: the loader's own way fetches a blob address, which the page's security policy refuses.
  loader.register((parser) => { parser.textureLoader = new TextureLoader(parser.options.manager); return { name: 'memoria-textures' }; });
  const answer = await fetch(file);
  if (!answer.ok) throw new Error('The figure did not load.');
  const gltf = await loader.parseAsync(await answer.arrayBuffer(), '');
  const model = gltf.scene;
  const joints: Record<string, Bone> = {};
  const meshes: SkinnedMesh[] = [];
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = NeutralToneMapping;
  renderer.autoClear = false;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');

  const lit: number[] = Array(12).fill(0);
  let want = [...lit];
  const uniforms = { uLit: { value: lit }, uAccent: { value: new Color() }, uSoft: { value: new Color() }, uRim: { value: new Color() }, uShorts: { value: new Color() }, uCloth: { value: new Vector2(9, 9) } };
  const skin = new MeshStandardMaterial({ roughness: 0.5 });
  const cloth = new MeshStandardMaterial({ roughness: 0.8 });
  patch(skin, uniforms, true);
  patch(cloth, uniforms, false);
  let body!: SkinnedMesh;
  model.traverse((node) => {
    if ((node as Bone).isBone) joints[node.name] = node as Bone;
    if (!(node as SkinnedMesh).isSkinnedMesh) return;
    const mesh = node as SkinnedMesh;
    mesh.frustumCulled = false;
    meshes.push(mesh);
    const own = mesh.material as MeshStandardMaterial;
    if (mesh.name.startsWith('shorts')) {
      cloth.side = own.side;
      mesh.material = cloth;
      const at = mesh.geometry.getAttribute('position');
      const v = V(0, 0, 0);
      let [low, high] = [9, -9];
      for (let i = 0; i < at.count; i++) { v.fromBufferAttribute(at, i).applyMatrix4(mesh.bindMatrix); low = Math.min(low, v.y); high = Math.max(high, v.y); }
      uniforms.uCloth.value.set(low + 0.03, high - 0.075);
    } else {
      body = mesh;
      // The file's colour is data: the muscle's number and how deep inside it a point sits.
      mesh.geometry.setAttribute('muscle', mesh.geometry.getAttribute('color'));
      skin.normalMap = own.normalMap;
      skin.aoMap = own.aoMap;
      mesh.material = skin;
    }
  });

  const scene = new Scene();
  const pivot = new Group();
  pivot.add(model);
  scene.add(pivot);
  const clip = (name: string) => gltf.animations.find((c) => c.name === name)!;
  // Loose fists for the run, read from the clip where the hands are closed.
  const fists: Record<string, Quaternion> = {};
  for (const track of clip('curl').tracks) {
    const name = track.name.split('.')[0]!;
    if (/thumb|index|fingers/.test(name) && track.name.endsWith('quaternion')) fists[name] = new Quaternion().fromArray(track.values).slerp(new Quaternion(), 0.12);
  }
  const run = runner(joints, meshes, fists);
  const mixer = new AnimationMixer(model);
  const stand = mixer.clipAction(clip('stand'));

  const sky = new HemisphereLight(undefined, undefined, 1.15);
  const sun = new DirectionalLight(undefined, 1.8);
  sun.position.set(1.5, 2.5, 3);
  const rims = [-1, 1].map((side) => { const light = new DirectionalLight(undefined, 2.6); light.position.set(side * 3, 1.5, -2); return light; });
  scene.add(sky, sun, ...rims);

  // A soft shadow on the floor, and the dashes of a road that pass under a run.
  const blot = document.createElement('canvas');
  blot.width = blot.height = 64;
  const paint = blot.getContext('2d')!;
  const fade = paint.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, share] of [[0, 100], [0.5, 33], [1, 0]] as const) fade.addColorStop(at, `color-mix(in srgb, CanvasText ${share}%, transparent)`);
  paint.fillStyle = fade;
  paint.fillRect(0, 0, 64, 64);
  const floor = new Mesh(new PlaneGeometry(1, 0.62), new MeshBasicMaterial({ map: new CanvasTexture(blot), transparent: true, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2;
  const road = new Group();
  const dash = new MeshBasicMaterial({ transparent: true, opacity: 0.5 });
  for (let i = 0; i < 11; i++) {
    for (const x of [-0.32, 0.32]) {
      const mark = new Mesh(new PlaneGeometry(0.02, 0.24), dash);
      mark.rotation.x = -Math.PI / 2;
      mark.position.x = x;
      road.add(mark);
    }
  }
  scene.add(floor, road);

  // The middle of each muscle on the standing body, for its label.
  stand.play();
  mixer.setTime(0);
  model.updateMatrixWorld(true);
  const spots: Partial<Record<MuscleGroup, { back: boolean; at: Vector3 }>> = {};
  {
    const points = body.geometry.getAttribute('position');
    const muscle = body.geometry.getAttribute('muscle');
    const sums = MUSCLE_GROUPS.map(() => ({ at: V(0, 0, 0), n: 0 }));
    const v = V(0, 0, 0);
    for (let i = 0; i < points.count; i += 2) {
      const sum = sums[Math.round(muscle.getX(i) * 16) - 1];
      if (!sum || muscle.getY(i) < 0.4) continue;
      body.getVertexPosition(i, v).applyMatrix4(body.matrixWorld);
      if (v.x < 0) continue;
      sum.at.add(v);
      sum.n++;
    }
    MUSCLE_GROUPS.forEach((name, i) => { spots[name] = { back: ['back', 'triceps', 'glutes', 'hamstrings', 'calves'].includes(name), at: sums[i]!.at.divideScalar(sums[i]!.n || 1) }; });
  }

  const camera = new PerspectiveCamera(FOV, 1, 0.1, 60);
  let host: HTMLElement | null = null;
  let motion: Motion = 'pair';
  let playing = true;
  let phase = 0.3;
  let born = 0;
  let next = 0;
  let last = 0;
  let seen = true;
  let turn = 0;
  let turnTo = 0;
  let from: number | null = null;
  let onFrame: ((find: Find) => void) | undefined;

  const colour = () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    skin.color.copy(token('--figure-skin'));
    cloth.color.copy(token('--figure-cloth'));
    uniforms.uShorts.value.copy(cloth.color);
    uniforms.uAccent.value.copy(token('--accent'));
    uniforms.uSoft.value.copy(token('--accent').lerp(token('--accent-2'), 0.75));
    const white = token('--figure-light');
    const rim = token('--figure-rim');
    uniforms.uRim.value.copy(rim).multiplyScalar(0.41);
    sun.color.copy(white);
    sky.color.copy(white);
    sky.groundColor.copy(token('--figure-ground'));
    rims.forEach((light, i) => { light.color.copy(rim); light.intensity = dark && i ? 3.4 : 2.6; });
    floor.material.color.copy(cloth.color);
    floor.material.opacity = dark ? 0.8 : 0.35;
    dash.color.copy(token('--text'));
  };

  const landing = (x: number) => 1 - (1 - clamp(x)) ** 4;
  function shot(x: number, w: number, h: number, angle: number, back: boolean) {
    const running = motion === 'run';
    const tall = Math.max(running ? 2.02 : 1.92, ((running ? 1.42 : 0.86) * h) / w);
    const middle = running ? 0.9 : 0.885;
    camera.aspect = w / h;
    camera.position.set(0, middle + (running ? 0.1 : 0), tall / 2 / Math.tan((FOV * rad) / 2));
    camera.lookAt(0, middle, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    pivot.rotation.y = road.rotation.y = angle;
    renderer.setViewport(x, 0, w, h);
    renderer.setScissor(x, 0, w, h);
    renderer.render(scene, camera);
    if (!running) {
      onFrame?.((name) => {
        const spot = spots[name];
        if (!spot || spot.back !== back) return null;
        const p = spot.at.clone().applyAxisAngle(Y, angle).project(camera);
        return { x: x + ((p.x + 1) / 2) * w, y: ((1 - p.y) / 2) * h };
      });
    }
  }
  function draw(now: number, box: HTMLElement) {
    const { clientWidth: w, clientHeight: h } = box;
    if (!w || !h) return;
    const age = still() ? 9 : (now - born) / 1000;
    renderer.setScissorTest(false);
    renderer.clear();
    renderer.setScissorTest(true);
    road.visible = motion === 'run';
    if (motion === 'run') shot(0, w, h, Math.PI / 2 - 0.22 + turn, false);
    else {
      // They turn to face you as they arrive.
      const arriving = (1 - landing(age / 1.6)) * -1.75;
      shot(0, w / 2, h, arriving + turn, false);
      shot(w / 2, w / 2, h, Math.PI + arriving + turn, true);
    }
    canvas.style.opacity = String(clamp(age / 0.5));
    box.dataset.live = '';
  }
  function tick(now: number) {
    next = 0;
    if (!host) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    const calm = still();
    if (calm || motion === 'run' || now - born > 900) for (let i = 0; i < 12; i++) lit[i]! += (want[i]! - lit[i]!) * (calm ? 1 : 1 - Math.exp(-dt * 5));
    turn += (turnTo - turn) * (calm ? 1 : 1 - Math.exp(-dt * 14));
    if (motion === 'run') {
      if (playing && !calm) phase += dt * 1.36;
      run(phase);
      road.children.forEach((mark, i) => { mark.position.z = ((((Math.floor(i / 2) * 0.5 - phase * 2) % 5.5) + 5.5) % 5.5) - 2.75; });
    }
    draw(now, host);
    const moving = !calm && ((motion === 'run' && playing) || now - born < 1800);
    if (moving || Math.abs(turn - turnTo) > 0.002 || lit.some((v, i) => Math.abs(v - want[i]!) > 0.003)) wake();
    else last = 0;
  }
  const wake = () => { if (!next && host && seen && !document.hidden) next = requestAnimationFrame(tick); };
  const watch = new IntersectionObserver((entries) => {
    seen = entries.at(-1)!.isIntersecting;
    if (seen) wake();
    else { cancelAnimationFrame(next); next = last = 0; }
  });
  const resize = new ResizeObserver(() => { if (host?.clientWidth) { renderer.setSize(host.clientWidth, host.clientHeight, false); wake(); } });
  document.addEventListener('visibilitychange', wake);
  canvas.addEventListener('pointerdown', (e) => { from = e.clientX; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (from !== null) { turnTo += (e.clientX - from) * 0.011; from = e.clientX; wake(); } });
  for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => { from = null; });

  return {
    show(box, how, frame) {
      watch.disconnect();
      resize.disconnect();
      if (host) delete host.dataset.live;
      host = box;
      if (!box) { cancelAnimationFrame(next); next = 0; canvas.remove(); return; }
      motion = how;
      onFrame = frame;
      turn = turnTo = last = 0;
      born = performance.now();
      playing = true;
      for (const mesh of meshes) mesh.morphTargetInfluences?.fill(0);
      if (how === 'run') { mixer.stopAllAction(); if (still()) phase = 0.8; }
      else { stand.reset().play(); mixer.setTime(0); lit.fill(0); }
      canvas.style.opacity = '0';
      box.append(canvas);
      colour();
      renderer.setSize(box.clientWidth, box.clientHeight, false);
      seen = true;
      watch.observe(box);
      resize.observe(box);
      wake();
    },
    light(map) { want = [0, ...MUSCLE_GROUPS.map((m) => map[m] ?? 0)]; wake(); },
    play(on) { playing = on; wake(); },
    recolour() { colour(); wake(); },
  };
}

let made: Promise<Moving> | undefined;
/** The one moving body. Browsers allow few live 3D canvases, so every card shares it. */
export const moving = (): Promise<Moving> => (made ??= create().catch((error: unknown) => { made = undefined; throw error; }));
