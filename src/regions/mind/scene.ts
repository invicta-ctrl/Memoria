// The three.js brainfield. Only ever loaded with import(), which keeps three out of the first load.
import { BufferAttribute, BufferGeometry, Color, Group, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, MeshBasicMaterial, PerspectiveCamera, Points, PointsMaterial, Scene, SphereGeometry, SRGBColorSpace, Vector3, WebGLRenderer } from 'three';
import { pillarToken } from '../../core/rules';
import { tokenRgb } from '../../core/theme';
import { LARGE } from './graph-layout';
import { positions, silhouette, type Frame, type Vec, type View } from './logic';

const MORPH_MS = 420;
const FOV = 35;

export function createScene(host: HTMLElement, tier: 'full' | 'light', onLost: () => void): View {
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

  const dustGeometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(silhouette(full ? 2400 : 800).flat()), 3));
  const dustMaterial = new PointsMaterial({ size: 0.022, transparent: true });
  const edgeGeometry = new BufferGeometry();
  const edgeMaterial = new LineBasicMaterial({ transparent: true, opacity: 0.35 });
  const lines = new LineSegments(edgeGeometry, edgeMaterial);
  const sphere = new SphereGeometry(1, full ? 16 : 8, full ? 12 : 6);
  // Thousands of dots are each too small to show the finer shape, and drawing it would hold the screen.
  const coarse = new SphereGeometry(1, 8, 6);
  const nodeMaterial = new MeshBasicMaterial();
  // Positions change under the cached bounds, so culling is off.
  lines.frustumCulled = false;
  group.add(new Points(dustGeometry, dustMaterial), lines);
  let mesh: InstancedMesh | null = null;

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
  let request = 0;
  let disposed = false;
  let onScreen = true;
  const visible = () => onScreen && !document.hidden;

  const draw = () => {
    if (disposed || !visible()) return;
    group.rotation.y = yaw + sway;
    renderer.render(scene, camera);
  };

  /** Moves every node and edge to where it is `share` of the way through a morph. */
  const place = (share: number) => {
    if (!frame || !mesh) return;
    const ease = 1 - (1 - share) ** 3;
    const matrix = new Matrix4();
    now = new Map();
    frame.nodes.forEach((node, i) => {
      const b = to.get(node.id)!;
      const a = from.get(node.id) ?? b;
      const p: Vec = [a[0] + (b[0] - a[0]) * ease, a[1] + (b[1] - a[1]) * ease, a[2] + (b[2] - a[2]) * ease];
      now.set(node.id, p);
      const size = node.id === frame!.selected ? 0.07 : node.kind === 'hub' ? 0.048 : 0.033;
      mesh!.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(...p));
    });
    mesh.instanceMatrix.needsUpdate = true;
    const ends: number[] = [];
    for (const edge of frame.edges) {
      const a = now.get(edge.source);
      const b = now.get(edge.target);
      if (a && b) ends.push(...a, ...b);
    }
    edgeGeometry.setAttribute('position', new BufferAttribute(new Float32Array(ends), 3));
    dustMaterial.opacity = 0.7 * (frame.layout === 'cortex' ? ease : 1 - ease);
  };

  const tick = (time: number) => {
    request = 0;
    if (morphing) {
      const share = Math.min(1, (time - start) / MORPH_MS);
      place(share);
      morphing = share < 1;
    }
    // The phase, not the angle, advances, so the sway turns back at each end.
    if (swaying) {
      if (clock) phase += (time - clock) / 4000;
      clock = time;
      sway = Math.sin(phase) * 0.35;
    }
    draw();
    if (morphing || swaying) run();
  };
  const run = () => {
    // React can still call a view in the commit that disposed it; a new frame then would loop for good.
    if (disposed || !visible()) return;
    request ||= requestAnimationFrame(tick);
  };

  // Nothing is drawn while nobody can see the field. The observer also reports once on starting.
  const show = () => {
    if (!visible()) {
      cancelAnimationFrame(request);
      request = 0;
      return;
    }
    // Forgets the last tick, so the sway carries on from where it stopped.
    clock = 0;
    draw();
    if (morphing || swaying) run();
  };
  const watch = new IntersectionObserver((entries) => {
    onScreen = entries.at(-1)!.isIntersecting;
    show();
  });
  watch.observe(host);
  document.addEventListener('visibilitychange', show);

  const paint = () => {
    if (!frame || !mesh) return;
    const color = new Color();
    const read = (name: `--${string}`) => {
      const { r, g, b } = tokenRgb(name);
      return new Color().setRGB(r, g, b, SRGBColorSpace);
    };
    const bg = read('--bg');
    const cache = new Map<string, Color>();
    const token = (name: `--${string}`) => cache.get(name) ?? cache.set(name, read(name)).get(name)!;
    frame.nodes.forEach((node, i) => {
      color.copy(token(node.id === frame!.selected ? '--text' : pillarToken(node.pillar)));
      if (frame!.lit && !frame!.lit.has(node.id) && node.id !== frame!.selected) color.lerp(bg, 0.8);
      mesh!.setColorAt(i, color);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    dustMaterial.color.copy(token('--text-3'));
    edgeMaterial.color.copy(token('--text-3'));
  };

  const resize = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Far enough back that the widest layout fits both ways.
    const half = Math.tan((FOV * Math.PI) / 360);
    camera.position.z = Math.max(1.35 / half, 1.95 / (half * camera.aspect)) + 0.6;
    camera.updateProjectionMatrix();
    draw();
  });
  resize.observe(host);
  canvas.addEventListener('webglcontextlost', onLost);

  return {
    set(next) {
      const moved = frame !== null && frame.layout !== next.layout;
      frame = next;
      if (mesh?.count !== next.nodes.length) {
        if (mesh) {
          group.remove(mesh);
          mesh.dispose();
        }
        mesh = new InstancedMesh(next.nodes.length > LARGE ? coarse : sphere, nodeMaterial, next.nodes.length);
        mesh.frustumCulled = false;
        group.add(mesh);
      }
      const target = positions(next.nodes, next.layout);
      if (moved && !next.still) {
        from = now;
        start = performance.now();
        morphing = true;
      } else if (moved || next.still) {
        morphing = false;
      }
      to = target;
      if (!morphing) place(1);
      paint();
      if (morphing) run();
      else draw();
    },
    turn(radians) {
      yaw += radians;
      draw();
    },
    sway(on) {
      swaying = on;
      clock = 0;
      if (on) run();
    },
    dots() {
      const point = new Vector3();
      group.updateMatrixWorld();
      return [...now].map(([id, p]) => {
        point.set(...p).applyMatrix4(group.matrixWorld).project(camera);
        return { id, x: ((point.x + 1) / 2) * host.clientWidth, y: ((1 - point.y) / 2) * host.clientHeight };
      });
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(request);
      resize.disconnect();
      watch.disconnect();
      document.removeEventListener('visibilitychange', show);
      canvas.removeEventListener('webglcontextlost', onLost);
      mesh?.dispose();
      for (const owned of [dustGeometry, edgeGeometry, sphere, coarse, dustMaterial, edgeMaterial, nodeMaterial]) owned.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
