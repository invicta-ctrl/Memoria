// The three.js brainfield. Only ever loaded with import(), which keeps three out of the first load.
import { BufferAttribute, BufferGeometry, Color, DataTexture, Group, LinearFilter, LineBasicMaterial, LineSegments, PerspectiveCamera, Points, PointsMaterial, Scene, ShaderMaterial, SRGBColorSpace, Vector3, WebGLRenderer, WebGLRenderTarget } from 'three';
import { createLoop } from '../../core/frames';
import { pillarToken } from '../../core/rules';
import { tokenRgb } from '../../core/theme';
import { PILLARS } from '../../core/types';
import { AI_SHELL, dustPoints, HALO, SHOWN } from './brain';
import { dotShare, encodeId, flightTo, leastDot, nearestId, ownLines, positions, type Frame, type Vec, type View } from './logic';
import { DOT_FRAGMENT, DOT_VERTEX, glowGrainPicture, LIGHT_FRAGMENT, LIGHT_VERTEX, lightPicture, PICK_FRAGMENT, PICK_VERTEX, STATE_WIDTH } from './sprites';

const MORPH_MS = 420;
const FOV = 35;
/** How far from a dot's shape, in CSS pixels, a press or the mouse still finds it, and the square that is then drawn. */
const REACH = 27;
const PATCH = REACH * 2 + 1;
/** After a flight the camera stands off the node by this share of the distance that shows everything. */
const CLOSE = 0.45;
/** How long a signal's light takes from a record to the ones it is tied to. */
const TRAVEL_MS = 1400;

/** Writes a geometry's points into the buffer it has, where they fit, so that drawing again leaves nothing behind. */
function fill(geometry: BufferGeometry, values: number[]) {
  const held = geometry.getAttribute('position') as BufferAttribute | undefined;
  if (held && held.array.length === values.length) {
    held.array.set(values);
    held.needsUpdate = true;
    return;
  }
  // Frees the old buffer on the graphics chip: a new attribute alone would leave it there.
  geometry.dispose();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(values), 3));
}

/** `onFull` says that there are more records than this graphics chip can draw. */
export function createScene(host: HTMLElement, tier: 'full' | 'light', onLost: (lost: boolean) => void, onFull: () => void = () => {}): View {
  const full = tier === 'full';
  const renderer = new WebGLRenderer({ antialias: full, alpha: true });
  renderer.setPixelRatio(full ? Math.min(window.devicePixelRatio, 2) : 1);
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 40);
  const group = new Group();
  scene.add(group);

  const ratio = renderer.getPixelRatio();

  const dustGeometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(dustPoints(full ? 2000 : 700).flat()), 3));
  const dustMaterial = new PointsMaterial({ size: 0.016, transparent: true, depthWrite: false });
  const edgeGeometry = new BufferGeometry();
  // Only a picked record's own lines are drawn, so they are drawn clearly.
  const edgeMaterial = new LineBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false, depthTest: false });
  const lines = new LineSegments(edgeGeometry, edgeMaterial);
  // Positions change under the cached bounds, so culling is off.
  lines.frustumCulled = false;
  const dust = new Points(dustGeometry, dustMaterial);
  dust.frustumCulled = false;
  group.add(dust, lines);

  const picture = (data: Uint8Array, size: number) => {
    const texture = new DataTexture(data, size, size);
    texture.magFilter = texture.minFilter = LinearFilter;
    texture.needsUpdate = true;
    return texture;
  };
  const light = picture(lightPicture(64), 64);
  const glow = picture(glowGrainPicture(128), 128);
  const colors = () => new Color();
  const uniforms = {
    uState: { value: null as DataTexture | null },
    uLight: { value: light },
    uGlow: { value: glow },
    uArea: { value: PILLARS.map(colors) },
    uText: { value: colors() },
    uBack: { value: colors() },
    uFaint: { value: colors() },
    uSignal: { value: colors() },
    uAi: { value: colors() },
    /** A dot's width in the drawing's units, pixels to a unit at distance 1, and the least it is drawn. */
    uSize: { value: 0.07 },
    uScale: { value: 1 },
    uLeast: { value: 6 },
    /** -1 to 1, while the motion plays. */
    uBreath: { value: 0 },
  };
  // One point to a record, however many: its state comes from a data picture, so a change of state draws nothing anew.
  const dotGeometry = new BufferGeometry();
  const dotMaterial = new ShaderMaterial({ uniforms, vertexShader: DOT_VERTEX, fragmentShader: DOT_FRAGMENT, transparent: true });
  dotMaterial.name = 'records';
  const records = new Points(dotGeometry, dotMaterial);
  records.name = 'records';
  records.frustumCulled = false;
  group.add(records);
  let state: DataTexture | null = null;
  let count = -1;
  // Picking draws each record's number as its color into a small patch at the cursor. The graphics chip finds it,
  // so the processor's work does not grow with their number.
  const pickTarget = new WebGLRenderTarget(PATCH, PATCH);
  const pickMaterial = new ShaderMaterial({ uniforms, vertexShader: PICK_VERTEX, fragmentShader: PICK_FRAGMENT });
  // A signal's lights are in the scene only while they travel.
  const lightGeometry = new BufferGeometry();
  const lightMaterial = new ShaderMaterial({ uniforms, vertexShader: LIGHT_VERTEX, fragmentShader: LIGHT_FRAGMENT, transparent: true, depthTest: false, depthWrite: false });
  const lights = new Points(lightGeometry, lightMaterial);
  lights.name = 'signal';
  lights.frustumCulled = false;
  /** A signal on its way: each pair of records it goes between, from the one it is about. */
  let travel: { start: number; along: [string, string][] } | null = null;

  let frame: Frame | null = null;
  let from = new Map<string, Vec>();
  let to = new Map<string, Vec>();
  let now = new Map<string, Vec>();
  let start = 0;
  let morphing = false;
  let swaying = false;
  let yaw = 0;
  let sway = 0;
  let phase = 0;
  let clock = 0;
  let disposed = false;
  let lost = false;
  /** The mouse is over the field: the sway waits, so that dots hold still under it. */
  let holding = false;
  let job: { x: number; y: number; found: (id: string | null) => void } | null = null;
  /** Hover picks sent, the newest one answered, and how often the context was lost. */
  let sent = 0;
  let answered = 0;
  let losses = 0;
  /** The distance that shows everything, and the node the camera flew to. */
  let home = 5;
  let focus: { id: string; y: number; near: number } | null = null;
  let flight: { y: number; z: number; yaw: number; goal: number; start: number } | null = null;

  /** Pixels to one unit at distance 1, for a drawing of this height. */
  const pixels = (height: number) => height / (2 * Math.tan((FOV * Math.PI) / 360));
  const draw = () => {
    if (disposed || lost || !loop.seen()) return;
    group.rotation.y = yaw + sway;
    uniforms.uScale.value = pixels(host.clientHeight) * ratio;
    uniforms.uLeast.value = leastDot(frame?.nodes.length ?? 0) * ratio;
    renderer.render(scene, camera);
  };
  const swayingNow = () => swaying && !holding;
  const animating = () => morphing || flight !== null || travel !== null || swayingNow();
  const run = () => {
    if (!disposed && !lost) loop.run();
  };

  /** Puts the camera where it is `share` of the way through a flight, or at its aim when none is under way. */
  const shoot = (share: number) => {
    const y = focus?.y ?? 0;
    const z = focus ? focus.near + home * CLOSE : home;
    const ease = 1 - (1 - share) ** 3;
    const from = flight ?? { y, z, yaw, goal: yaw };
    camera.position.set(0, from.y + (y - from.y) * ease, from.z + (z - from.z) * ease);
    yaw = from.yaw + (from.goal - from.yaw) * ease;
    if (share >= 1) flight = null;
  };
  /** Flies to the aim from where the camera is, or jumps with reduced motion. */
  const aim = (goal: number) => {
    flight = { y: camera.position.y, z: camera.position.z, yaw, goal, start: performance.now() };
    if (frame?.still !== false) shoot(1);
    else run();
  };
  /** Stands far enough back that the widest of what is shown fits both ways: the halo, or past it the AI shell. */
  const stand = () => {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    const half = Math.tan((FOV * Math.PI) / 360);
    const shell = frame?.nodes.some((node) => frame!.places.get(node.id)!.standing === 'ai') ? AI_SHELL : 1;
    const [across, up] = frame?.layout === 'clusters' ? [1.95, 1.35] : [HALO[0] * shell, HALO[1] * shell];
    // The margin is for the near side of the field, which looks larger.
    home = Math.max(up / half, across / (half * (width / height))) + 0.8;
  };
  const goHome = () => {
    if (!focus) return;
    focus = null;
    aim(yaw);
  };

  /** Moves every record and line to where it is `share` of the way through a morph. */
  const place = (share: number) => {
    if (!frame) return;
    const ease = 1 - (1 - share) ** 3;
    const at = dotGeometry.getAttribute('position') as BufferAttribute;
    now = new Map();
    frame.nodes.forEach((node, i) => {
      const b = to.get(node.id)!;
      const a = from.get(node.id) ?? b;
      const p: Vec = [a[0] + (b[0] - a[0]) * ease, a[1] + (b[1] - a[1]) * ease, a[2] + (b[2] - a[2]) * ease];
      now.set(node.id, p);
      at.setXYZ(i, ...p);
    });
    at.needsUpdate = true;
    const ends: number[] = [];
    for (const edge of ownLines(frame.edges, frame.selected, frame.lit, frame.signal ?? null)) {
      const a = now.get(edge.source);
      const b = now.get(edge.target);
      if (a && b) ends.push(...a, ...b);
    }
    fill(edgeGeometry, ends);
    dustMaterial.opacity = 0.65 * (frame.layout === 'cortex' ? ease : 1 - ease);
  };

  /** Puts each light where it is `share` of the way along its line. */
  const move = (share: number) => {
    if (!travel) return;
    const at = travel.along.flatMap(([from, to]) => {
      const a = now.get(from)!;
      const b = now.get(to)!;
      return a.map((v, i) => v + (b[i]! - v) * share);
    });
    fill(lightGeometry, at);
  };
  const arrive = () => {
    travel = null;
    group.remove(lights);
  };
  /** Sends a light from each record of a new signal along its lines. With reduced motion nothing travels. */
  const signal = (next: Frame) => {
    arrive();
    if (next.still || !next.signal?.size) return;
    const along = ownLines(next.edges, null, null, next.signal).map(({ source, target }): [string, string] => (next.signal!.has(source) ? [source, target] : [target, source]));
    if (!along.length) return;
    travel = { start: performance.now(), along };
    move(0);
    group.add(lights);
    run();
  };

  const tick = (time: number) => {
    const moving = animating();
    if (morphing) {
      const share = Math.min(1, (time - start) / MORPH_MS);
      place(share);
      morphing = share < 1;
    }
    if (flight) shoot(Math.max(0, Math.min(1, (time - flight.start) / MORPH_MS)));
    if (travel) {
      const share = Math.max(0, (time - travel.start) / TRAVEL_MS);
      if (share >= 1) arrive();
      else move(share);
    }
    // The phase, not the angle, advances, so the sway turns back at each end.
    if (swayingNow()) {
      if (clock) phase += (time - clock) / 4000;
      clock = time;
      sway = Math.sin(phase) * 0.35;
      // An organising record breathes while the motion plays, and holds still with it.
      uniforms.uBreath.value = Math.sin(phase * 8);
    } else {
      // Forgets the last tick, so the sway carries on from where it stopped.
      clock = 0;
    }
    if (moving) draw();
    // One pick a frame at most, whatever the number of mouse moves.
    if (job) {
      const { x, y, found } = job;
      job = null;
      const order = ++sent;
      void pick(x, y).then((id) => {
        // No answer, or one older than what has been said or than the mouse leaving, says nothing.
        if (id === undefined || order <= answered) return;
        answered = order;
        found(id);
      });
    }
    return animating();
  };

  /** Draws the numbers of the records around a point into the patch, and leaves the picture's own state as it was. */
  const drawNumbers = (width: number, height: number, x: number, y: number) => {
    group.rotation.y = yaw + sway;
    try {
      camera.setViewOffset(width, height, Math.round(x) - REACH, Math.round(y) - REACH, PATCH, PATCH);
      dust.visible = lines.visible = lights.visible = false;
      records.material = pickMaterial;
      // The patch is measured in the page's pixels.
      uniforms.uScale.value = pixels(height);
      uniforms.uLeast.value = leastDot(frame!.nodes.length);
      renderer.setRenderTarget(pickTarget);
      renderer.render(scene, camera);
    } finally {
      renderer.setRenderTarget(null);
      records.material = dotMaterial;
      dust.visible = lines.visible = lights.visible = true;
      camera.clearViewOffset();
    }
  };

  /** The node at a point, null where there is none, and undefined when no answer could be had. */
  const pick = async (x: number, y: number): Promise<string | null | undefined> => {
    const { clientWidth: width, clientHeight: height } = host;
    if (disposed || lost || !frame || !width || !height) return undefined;
    const { nodes } = frame;
    const before = losses;
    const pixels = new Uint8Array(PATCH * PATCH * 4);
    try {
      drawNumbers(width, height, x, y);
      // Waits without stalling the page for the graphics chip.
      await renderer.readRenderTargetPixelsAsync(pickTarget, 0, 0, PATCH, PATCH, pixels);
    } catch {
      return undefined;
    }
    if (disposed || lost || losses !== before) return undefined;
    // Rows arrive bottom up, which changes no distance from the middle.
    return nodes[nearestId(pixels, REACH)]?.id ?? null;
  };

  // Nothing is drawn while nobody can see the field.
  const loop = createLoop(host, tick, () => {
    // A window hidden under the mouse never says that the mouse left.
    holding = false;
    clock = 0;
    draw();
    if (animating()) run();
  });

  const paint = () => {
    if (!frame || !state) return;
    const raw = (color: Color, name: `--${string}`) => {
      const { r, g, b } = tokenRgb(name);
      return color.setRGB(r, g, b);
    };
    // The shaders write what they are given, so these are the screen's own values.
    PILLARS.forEach((pillar, i) => raw(uniforms.uArea.value[i]!, pillarToken(pillar)));
    raw(uniforms.uText.value, '--text');
    raw(uniforms.uBack.value, '--bg');
    raw(uniforms.uFaint.value, '--text-3');
    // The newest thing is what the one orange is for.
    raw(uniforms.uSignal.value, '--accent');
    raw(uniforms.uAi.value, '--ai-words');
    const data = state.image.data as Uint8Array;
    frame.nodes.forEach((node, i) => {
      const chosen = node.id === frame!.selected;
      const unmatched = frame!.lit !== null && !frame!.lit.has(node.id);
      const passing = frame!.signal?.has(node.id) ?? false;
      data.set([PILLARS.indexOf(node.pillar), SHOWN.indexOf(frame!.places.get(node.id)!.standing), (chosen ? 1 : 0) + (unmatched ? 2 : 0) + (passing ? 4 : 0), 255], i * 4);
    });
    state.needsUpdate = true;
    uniforms.uSize.value = 0.07 * dotShare(frame.nodes.length);
    for (const [material, name] of [[dustMaterial, '--text-3'], [edgeMaterial, '--text']] as const) {
      const { r, g, b } = tokenRgb(name);
      material.color.setRGB(r, g, b, SRGBColorSpace);
    }
  };

  const resize = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    stand();
    if (!flight) shoot(1);
    camera.updateProjectionMatrix();
    draw();
  });
  resize.observe(host);

  const lose = (event: Event) => {
    // Without this the browser never gives the context back.
    event.preventDefault();
    lost = true;
    losses += 1;
    job = null;
    loop.halt();
    onLost(true);
  };
  // three has set up its state again by now, and uploads each shape and color when it next draws.
  const restore = () => {
    lost = false;
    clock = 0;
    draw();
    if (animating()) run();
    onLost(false);
  };
  canvas.addEventListener('webglcontextlost', lose);
  canvas.addEventListener('webglcontextrestored', restore);

  return {
    set(next) {
      // Past the chip's largest picture the states would not arrive, and every record would read as settled.
      if (Math.ceil(next.nodes.length / STATE_WIDTH) > renderer.capabilities.maxTextureSize) {
        onFull();
        return;
      }
      const moved = frame !== null && frame.layout !== next.layout;
      const cleared = frame?.selected != null && next.selected === null;
      const first = frame === null;
      const passed = frame?.signal ?? null;
      frame = next;
      if (count !== next.nodes.length) {
        count = next.nodes.length;
        dotGeometry.dispose();
        dotGeometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
        dotGeometry.setAttribute('pickColor', new BufferAttribute(new Uint8Array(next.nodes.flatMap((_, i) => encodeId(i))), 3, true));
        const rows = Math.max(1, Math.ceil(count / STATE_WIDTH));
        state?.dispose();
        state = uniforms.uState.value = new DataTexture(new Uint8Array(STATE_WIDTH * rows * 4), STATE_WIDTH, rows);
      }
      if (next.still) uniforms.uBreath.value = 0;
      const target = positions(next.nodes, next.layout, next.places);
      if (moved && !next.still) {
        from = now;
        start = performance.now();
        morphing = true;
      } else if (moved || next.still) {
        morphing = false;
      }
      to = target;
      const stood = home;
      stand();
      if (focus && (moved || cleared || !to.has(focus.id))) goHome();
      // The first drawing stands where it should at once. A field that grows or shrinks later is eased to.
      else if (first) shoot(1);
      else if (!flight && home !== stood) aim(yaw);
      // Reduced motion, turned on during a flight, ends it where it was going.
      else if (flight && next.still) shoot(1);
      if (!morphing) place(1);
      paint();
      if ((next.signal ?? null) !== passed) {
        // The signal's records are compared, not the set holding them: a render may make a new one.
        const same = passed?.size === next.signal?.size && [...(passed ?? [])].every((id) => next.signal?.has(id));
        if (!same) signal(next);
      }
      if (next.still) arrive();
      if (morphing) run();
      else draw();
    },
    turn(radians) {
      // Turning leaves a flown-to node behind: the camera goes back to the whole view, eased once.
      if (focus) {
        focus = null;
        aim(yaw + radians);
      } else {
        yaw += radians;
        // The way back keeps its own time, and the turn follows the pointer at once.
        if (flight) {
          flight.yaw += radians;
          flight.goal += radians;
        }
      }
      draw();
    },
    sway(on) {
      swaying = on;
      clock = 0;
      if (!on) return;
      goHome();
      run();
    },
    dots() {
      const point = new Vector3();
      group.rotation.y = yaw + sway;
      group.updateMatrixWorld();
      camera.updateMatrixWorld();
      return [...now].map(([id, p]) => {
        point.set(...p).applyMatrix4(group.matrixWorld).project(camera);
        return { id, x: ((point.x + 1) / 2) * host.clientWidth, y: ((1 - point.y) / 2) * host.clientHeight };
      });
    },
    pick,
    hover(at, found) {
      holding = at !== null;
      job = at && found ? { ...at, found } : null;
      // Once the mouse has left, what is still on its way is dropped.
      if (!at) answered = sent;
      if (job || swaying) run();
    },
    fly(id) {
      const position = to.get(id);
      if (!position || lost || disposed) return false;
      // A change of shape still under way would move the node out from under the camera.
      if (morphing) {
        morphing = false;
        place(1);
      }
      yaw += sway;
      swaying = false;
      sway = phase = 0;
      const { turn, y, near } = flightTo(position, yaw);
      focus = { id, y, near };
      aim(yaw + turn);
      draw();
      return true;
    },
    dispose() {
      disposed = true;
      loop.dispose();
      resize.disconnect();
      canvas.removeEventListener('webglcontextlost', lose);
      canvas.removeEventListener('webglcontextrestored', restore);
      state?.dispose();
      for (const owned of [dustGeometry, edgeGeometry, dotGeometry, lightGeometry, dustMaterial, edgeMaterial, dotMaterial, pickMaterial, lightMaterial, pickTarget, light, glow]) owned.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
