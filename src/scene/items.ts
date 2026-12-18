// Procedural items built only from three.js primitives: no downloaded models, no
// attribution. Each item is a list of parts with a slot transform; the bench flies
// parts into their slots as real pledges are held.
import * as THREE from 'three';
import type { ItemType } from '@/lib/types';

export interface PartSpec {
  name: string;
  geo: THREE.BufferGeometry;
  pos: THREE.Vector3; // slot position (item space, y up, origin at item base)
  rot: THREE.Euler;
  accent?: boolean; // emissive core part
}

export interface ItemSpec {
  type: ItemType;
  label: string;
  accent: string;
  height: number;
  parts: PartSpec[];
}

type V3 = [number, number, number];

/** Re-center a geometry on its bbox so parts spin about their own middle; returns the slot. */
function part(name: string, geo: THREE.BufferGeometry, pos: V3, rot: V3 = [0, 0, 0], accent = false): PartSpec {
  geo.computeBoundingBox();
  const c = new THREE.Vector3();
  geo.boundingBox!.getCenter(c);
  geo.translate(-c.x, -c.y, -c.z);
  const e = new THREE.Euler(...rot);
  const offset = c.clone().applyEuler(e);
  return { name, geo, pos: new THREE.Vector3(...pos).add(offset), rot: e, accent };
}

function extrude(points: [number, number][], depth: number, bevel = 0.012): THREE.ExtrudeGeometry {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 1.4, bevelSegments: 1, steps: 1 });
  g.translate(0, 0, -depth / 2);
  return g;
}

const mirror = (pts: [number, number][]) => pts.map(([x, y]) => [-x, y] as [number, number]).reverse();

function sword(): ItemSpec {
  const wing: [number, number][] = [[0, -0.05], [0.4, -0.01], [0.5, 0.08], [0.36, 0.05], [0, 0.04]];
  return {
    type: 'sword', label: 'Blade', accent: '#45dbff', height: 2.55,
    parts: [
      part('pommel', new THREE.OctahedronGeometry(0.11, 0).scale(1, 1.35, 1), [0, 0.1, 0]),
      part('collar', new THREE.CylinderGeometry(0.078, 0.06, 0.07, 8), [0, 0.22, 0]),
      part('grip', new THREE.CylinderGeometry(0.052, 0.058, 0.5, 12), [0, 0.5, 0]),
      part('ring-low', new THREE.TorusGeometry(0.064, 0.013, 6, 24), [0, 0.36, 0], [Math.PI / 2, 0, 0]),
      part('ring-high', new THREE.TorusGeometry(0.064, 0.013, 6, 24), [0, 0.64, 0], [Math.PI / 2, 0, 0]),
      part('guard', new THREE.BoxGeometry(0.34, 0.12, 0.15), [0, 0.8, 0]),
      part('wing-l', extrude(mirror(wing), 0.085), [-0.17, 0.8, 0]),
      part('wing-r', extrude(wing, 0.085), [0.17, 0.8, 0]),
      part('gem', new THREE.OctahedronGeometry(0.06, 0), [0, 0.8, 0.09], [0, 0, 0], true),
      part('blade-low', extrude([[-0.1, 0], [0.1, 0], [0.088, 0.82], [-0.088, 0.82]], 0.034), [0, 0.88, 0]),
      part('blade-high', extrude([[-0.088, 0], [0.088, 0], [0.068, 0.58], [0, 0.82], [-0.068, 0.58]], 0.034), [0, 1.73, 0]),
      part('fuller', new THREE.BoxGeometry(0.028, 1.32, 0.072), [0, 1.52, 0], [0, 0, 0], true),
    ],
  };
}

function shield(): ItemSpec {
  const hex: [number, number][] = [[0, 1.02], [0.74, 0.68], [0.68, -0.32], [0, -1.04], [-0.68, -0.32], [-0.74, 0.68]];
  const cy = 1.2;
  const rim: PartSpec[] = hex.map((a, i) => {
    const b = hex[(i + 1) % hex.length];
    const ax = new THREE.Vector2(...a), bx = new THREE.Vector2(...b);
    const dir = bx.clone().sub(ax);
    const n = new THREE.Vector2(-dir.y, dir.x).normalize(); // outward: points run clockwise
    const a2 = ax.clone().addScaledVector(dir, 0.05), b2 = ax.clone().addScaledVector(dir, 0.95);
    const pts: [number, number][] = [a2, b2, b2.clone().addScaledVector(n, 0.15), a2.clone().addScaledVector(n, 0.15)].map((v) => [v.x, v.y]);
    const g = extrude(pts, 0.13, 0.01);
    return part(`rim-${i}`, g, [0, cy, 0]);
  });
  return {
    type: 'shield', label: 'Shield', accent: '#7a8cff', height: 2.4,
    parts: [
      part('plate', extrude(hex, 0.06, 0.02), [0, cy, 0]),
      ...rim,
      part('grip', new THREE.BoxGeometry(0.12, 0.62, 0.08), [0, cy, -0.13]),
      part('boss', new THREE.CylinderGeometry(0.27, 0.32, 0.12, 6), [0, cy + 0.05, 0.09], [Math.PI / 2, 0, 0]),
      part('boss-ring', new THREE.TorusGeometry(0.36, 0.018, 6, 6), [0, cy + 0.05, 0.06], [0, 0, Math.PI / 6], true),
      part('core', new THREE.OctahedronGeometry(0.12, 0), [0, cy + 0.05, 0.2], [0, 0, 0], true),
      part('strip-l', new THREE.BoxGeometry(0.034, 0.86, 0.03), [-0.44, cy, 0.05], [0, 0, 0], true),
      part('strip-r', new THREE.BoxGeometry(0.034, 0.86, 0.03), [0.44, cy, 0.05], [0, 0, 0], true),
    ],
  };
}

function staff(): ItemSpec {
  const prong = (i: number): PartSpec => {
    const a = (i / 3) * Math.PI * 2;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.07, 0, 0), new THREE.Vector3(0.24, 0.22, 0), new THREE.Vector3(0.3, 0.46, 0), new THREE.Vector3(0.12, 0.72, 0),
    ]);
    const g = new THREE.TubeGeometry(curve, 24, 0.022, 6, false);
    g.rotateY(a);
    return part(`prong-${i}`, g, [0, 2.1, 0]);
  };
  return {
    type: 'staff', label: 'Staff', accent: '#b47bff', height: 2.85,
    parts: [
      part('butt', new THREE.ConeGeometry(0.07, 0.2, 6).rotateX(Math.PI), [0, 0.1, 0]),
      part('shaft-low', new THREE.CylinderGeometry(0.045, 0.05, 1.0, 12), [0, 0.7, 0]),
      part('wrap', new THREE.CylinderGeometry(0.06, 0.06, 0.3, 12), [0, 0.92, 0]),
      part('collar', new THREE.CylinderGeometry(0.078, 0.078, 0.08, 6), [0, 1.24, 0]),
      part('shaft-high', new THREE.CylinderGeometry(0.04, 0.045, 0.78, 12), [0, 1.67, 0]),
      part('head', new THREE.CylinderGeometry(0.06, 0.095, 0.14, 6), [0, 2.1, 0]),
      prong(0), prong(1), prong(2),
      part('crystal', new THREE.IcosahedronGeometry(0.13, 0).scale(1, 1.45, 1), [0, 2.5, 0], [0, 0, 0], true),
      part('orbit', new THREE.TorusGeometry(0.27, 0.01, 6, 64), [0, 2.5, 0], [1.2, 0.2, 0], true),
    ],
  };
}

function pickaxe(): ItemSpec {
  const y = 2.15;
  return {
    type: 'pickaxe', label: 'Pickaxe', accent: '#3dffd0', height: 2.35,
    parts: [
      part('cap', new THREE.CylinderGeometry(0.075, 0.07, 0.1, 8), [0, 0.05, 0]),
      part('handle', new THREE.CylinderGeometry(0.05, 0.06, 2.0, 12), [0, 1.05, 0]),
      part('wrap-low', new THREE.CylinderGeometry(0.068, 0.068, 0.12, 12), [0, 0.35, 0]),
      part('wrap-high', new THREE.CylinderGeometry(0.068, 0.068, 0.12, 12), [0, 0.6, 0]),
      part('head', new THREE.BoxGeometry(0.3, 0.26, 0.22), [0, y, 0]),
      part('pick', extrude([[0, 0.1], [-0.55, 0.06], [-1.0, -0.14], [-0.55, -0.05], [0, -0.1]], 0.12, 0.015), [-0.15, y, 0]),
      part('adze', extrude([[0, 0.12], [0.42, 0.21], [0.48, -0.21], [0, -0.12]], 0.12, 0.015), [0.15, y, 0]),
      part('plate-low', new THREE.BoxGeometry(0.36, 0.05, 0.25), [0, y - 0.15, 0]),
      part('plate-high', new THREE.BoxGeometry(0.36, 0.05, 0.25), [0, y + 0.15, 0]),
      part('gem', new THREE.OctahedronGeometry(0.08, 0), [0, y, 0.13], [0, 0, 0], true),
      part('strip', new THREE.BoxGeometry(0.58, 0.022, 0.135), [-0.5, y + 0.01, 0], [0, 0, -0.08], true),
    ],
  };
}

export function buildItem(type: ItemType): ItemSpec {
  switch (type) {
    case 'shield': return shield();
    case 'staff': return staff();
    case 'pickaxe': return pickaxe();
    default: return sword();
  }
}
