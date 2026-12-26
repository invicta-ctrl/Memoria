// The seven floating pieces, one per area, built here from simple shapes. Each fits in a ball of radius 1.
import { BoxGeometry, BufferGeometry, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, Shape, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { tokenRgb } from '../core/theme';
import type { RegionId } from '../core/types';

export const token = (name: `--${string}`): Color => {
  const { r, g, b } = tokenRgb(name);
  return new Color().setRGB(r, g, b, SRGBColorSpace);
};

const at = (geometry: BufferGeometry, material: MeshStandardMaterial, x = 0, y = 0, z = 0, turn: [number, number, number] = [0, 0, 0]) => {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(...turn);
  return mesh;
};

/** A rod between two points. */
const rod = (from: Vector3, to: Vector3, radius: number, material: MeshStandardMaterial) => {
  const mesh = new Mesh(new CylinderGeometry(radius, radius, from.distanceTo(to), 12), material);
  mesh.position.copy(from).add(to).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), to.clone().sub(from).normalize());
  return mesh;
};

function heart(): BufferGeometry {
  const s = new Shape();
  s.moveTo(0, -0.8);
  s.bezierCurveTo(-0.25, -0.5, -0.95, -0.1, -0.85, 0.42);
  s.bezierCurveTo(-0.76, 0.86, -0.2, 0.9, 0, 0.42);
  s.bezierCurveTo(0.2, 0.9, 0.76, 0.86, 0.85, 0.42);
  s.bezierCurveTo(0.95, -0.1, 0.25, -0.5, 0, -0.8);
  const geometry = new ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelSize: 0.13, bevelThickness: 0.2, bevelSegments: 8, curveSegments: 20 });
  geometry.center();
  return geometry;
}

/** A ball split in two halves and folded, close enough to a brain at this size. */
function brain(): BufferGeometry {
  const raw = new IcosahedronGeometry(0.8, 24);
  // Welded, so the folds shade smoothly.
  raw.deleteAttribute('normal');
  raw.deleteAttribute('uv');
  const geometry = mergeVertices(raw, 1e-4);
  const p = geometry.getAttribute('position');
  const v = new Vector3();
  for (let i = 0; i < p.count; i += 1) {
    v.fromBufferAttribute(p, i);
    const n = v.clone().normalize();
    const bend = Math.sin(n.y * 5 + Math.sin(n.z * 4) * 1.4) + Math.sin(n.z * 7 + Math.sin(n.y * 5 + n.x * 3) * 1.6);
    const fold = 0.09 * Math.abs(bend) ** 0.6;
    const split = 0.24 * Math.exp(-((n.x / 0.09) ** 2)) * (n.y > -0.5 ? 1 : 0.4);
    v.multiplyScalar(0.94 + fold - split);
    v.set(v.x * 0.92, v.y * 0.82 + Math.max(0, -0.3 - n.y) * 0.16, v.z * 1.08);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function createPiece(area: RegionId): Group {
  const color = token(`--accent-${area}`);
  const main = new MeshStandardMaterial({ color, roughness: 0.28, metalness: 0.08 });
  const deep = new MeshStandardMaterial({ color: color.clone().multiplyScalar(0.42), roughness: 0.35, metalness: 0.15 });
  const pale = new MeshStandardMaterial({ color: token('--look-snow'), roughness: 0.4 });
  const metal = new MeshStandardMaterial({ color: token('--look-steel'), roughness: 0.22, metalness: 0.75 });
  const g = new Group();

  if (area === 'pulse') g.add(at(heart(), main));
  if (area === 'mind') g.add(at(brain(), main));
  if (area === 'body') {
    g.add(at(new CylinderGeometry(0.1, 0.1, 1.9, 20), metal, 0, 0, 0, [0, 0, Math.PI / 2]));
    for (const side of [-1, 1]) {
      g.add(at(new CylinderGeometry(0.62, 0.62, 0.24, 40), main, side * 0.5, 0, 0, [0, 0, Math.PI / 2]));
      g.add(at(new CylinderGeometry(0.44, 0.44, 0.2, 40), deep, side * 0.73, 0, 0, [0, 0, Math.PI / 2]));
    }
  }
  if (area === 'rhythm') {
    // Two arrows chasing each other round a ring.
    for (const half of [0, Math.PI]) {
      const arm = new Group();
      arm.add(at(new TorusGeometry(0.66, 0.15, 18, 40, Math.PI * 0.72), half ? deep : main));
      arm.add(at(new SphereGeometry(0.15, 18, 14), half ? deep : main, 0.66, 0, 0));
      const end = Math.PI * 0.72;
      arm.add(at(new ConeGeometry(0.33, 0.46, 28), half ? deep : main, Math.cos(end + 0.18) * 0.66, Math.sin(end + 0.18) * 0.66, 0, [0, 0, end + 0.18]));
      arm.rotation.z = half;
      g.add(arm);
    }
  }
  if (area === 'focus') {
    // A target with an arrow in it.
    g.add(at(new CylinderGeometry(0.84, 0.84, 0.16, 48), main, 0, 0, 0, [Math.PI / 2, 0, 0]));
    g.add(at(new CylinderGeometry(0.6, 0.6, 0.2, 48), pale, 0, 0, 0, [Math.PI / 2, 0, 0]));
    g.add(at(new CylinderGeometry(0.37, 0.37, 0.24, 48), main, 0, 0, 0, [Math.PI / 2, 0, 0]));
    g.add(at(new CylinderGeometry(0.14, 0.14, 0.28, 32), pale, 0, 0, 0, [Math.PI / 2, 0, 0]));
    const tail = new Vector3(0.62, 0.6, 0.85);
    g.add(rod(new Vector3(0, 0, 0.1), tail, 0.045, metal));
    for (const turn of [0, Math.PI / 2]) {
      const fin = at(new BoxGeometry(0.24, 0.3, 0.025), deep, tail.x * 0.93, tail.y * 0.93, tail.z * 0.93 + 0.01);
      fin.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), tail.clone().normalize());
      fin.rotateY(turn);
      g.add(fin);
    }
  }
  if (area === 'network') {
    const points = [new Vector3(-0.05, 0.02, 0.1), new Vector3(-0.68, 0.42, -0.1), new Vector3(0.6, 0.58, 0), new Vector3(0.66, -0.42, 0.15), new Vector3(-0.42, -0.66, 0)];
    points.forEach((point, i) => {
      g.add(at(new SphereGeometry(i ? 0.21 : 0.33, 28, 20), i % 2 ? deep : main, point.x, point.y, point.z));
      if (i) g.add(rod(points[0]!, point, 0.05, metal));
    });
  }
  if (area === 'notes') {
    g.add(at(new RoundedBoxGeometry(1.16, 1.5, 0.2, 5, 0.08), main, 0, 0, -0.06));
    g.add(at(new RoundedBoxGeometry(0.98, 1.32, 0.12, 4, 0.04), pale, 0.03, 0, 0.06));
    for (const [y, w] of [[0.36, 0.62], [0.12, 0.62], [-0.12, 0.4]] as const) g.add(at(new RoundedBoxGeometry(w, 0.075, 0.03, 3, 0.014), deep, -0.31 + w / 2 + 0.02, y, 0.125));
    const pencil = new Group();
    pencil.add(at(new CapsuleGeometry(0.09, 0.8, 6, 16), main, 0, 0.1, 0), at(new ConeGeometry(0.09, 0.24, 16), pale, 0, -0.45, 0, [Math.PI, 0, 0]), at(new CylinderGeometry(0.095, 0.095, 0.1, 16), metal, 0, 0.44, 0));
    pencil.position.set(0.5, -0.28, 0.32);
    pencil.rotation.set(0.15, 0, -0.55);
    g.add(pencil);
  }
  return g;
}
