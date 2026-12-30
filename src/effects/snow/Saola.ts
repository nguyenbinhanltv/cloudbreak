import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, Vector3, type Material } from 'three';
import { smooth } from '../../world/road/noise';
import { mixRgb, join, linear, paint } from './shapes';

/**
 * The saola: an antelope of the Annamite forests, dark brown with white marks on its face and two long, straight horns.
 * Hardly anybody has ever seen one alive. It looks along -z; its feet stand at y = 0. Metres, life size.
 */

type Rgb = readonly [number, number, number];
/** A slice through a limb: height and place along the animal, half its width and half its depth. */
type Slice = readonly [y: number, z: number, w: number, h: number];

const COAT = linear('#6b3d20');
const DARK = linear('#21130c');
const CREAM = linear('#efe3cf');

/** A tube along slices that lie in one plane. `x` says how far to the side each of them is. */
function tube(slices: readonly Slice[], x: (t: number) => number, corners: number, tint: (at: Vector3) => Rgb): BufferGeometry {
  // A few more slices between the given ones, on a smooth curve.
  const fine: Slice[] = [];
  const at = (i: number): Slice => slices[Math.min(slices.length - 1, Math.max(0, i))];
  for (let i = 0; i < slices.length - 1; i++) {
    for (let k = 0; k < 3; k++) {
      const t = k / 3;
      fine.push([0, 1, 2, 3].map((c) => {
        const [a, b, e, f] = [at(i - 1)[c], at(i)[c], at(i + 1)[c], at(i + 2)[c]];
        const v = b + 0.5 * t * (e - a + t * (2 * a - 5 * b + 4 * e - f + t * (3 * (b - e) + f - a)));
        return c < 2 ? v : Math.max(0.002, v);
      }) as unknown as Slice);
    }
  }
  fine.push(slices[slices.length - 1]);
  const position: number[] = [];
  const index: number[] = [];
  fine.forEach(([y, z, w, h], i) => {
    const [a, b] = [fine[Math.max(0, i - 1)], fine[Math.min(fine.length - 1, i + 1)]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    // Across the way of the spine, within its plane.
    const [ny, nz] = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
    const side = x(i / (fine.length - 1));
    for (let c = 0; c < corners; c++) {
      const angle = (c / corners) * Math.PI * 2;
      position.push(side + Math.cos(angle) * w, y + Math.sin(angle) * h * ny, z + Math.sin(angle) * h * nz);
    }
    if (i === fine.length - 1) return;
    for (let c = 0; c < corners; c++) {
      const [p, q] = [i * corners + c, i * corners + ((c + 1) % corners)];
      index.push(p, p + corners, q, q, p + corners, q + corners);
    }
  });
  // Closed ends.
  for (const end of [0, fine.length - 1]) {
    const middle = position.length / 3;
    position.push(x(end ? 1 : 0), fine[end][0], fine[end][1]);
    for (let c = 0; c < corners; c++) {
      const [p, q] = [end * corners + c, end * corners + ((c + 1) % corners)];
      index.push(...(end ? [q, p, middle] : [p, q, middle]));
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return paint(g, tint);
}

const ball = (x: number, y: number, z: number, sx: number, sy: number, sz: number, tint: Rgb): BufferGeometry =>
  paint(new SphereGeometry(1, 8, 6).scale(sx, sy, sz).translate(x, y, z), tint);

function bodyShape(): BufferGeometry {
  const trunk: Slice[] = [
    [0.72, 0.65, 0.05, 0.06], [0.75, 0.6, 0.125, 0.14], [0.765, 0.46, 0.178, 0.195], [0.735, 0.25, 0.185, 0.205], [0.71, 0, 0.19, 0.21], [0.72, -0.24, 0.182, 0.215],
    [0.77, -0.4, 0.15, 0.2], [0.88, -0.53, 0.103, 0.15], [1.02, -0.62, 0.08, 0.115], [1.13, -0.68, 0.07, 0.092],
  ];
  const coat = (at: Vector3): Rgb => {
    // A dark line runs along the back, a pale band across the rump.
    const line = (1 - smooth(0.012, 0.045, Math.abs(at.x))) * smooth(0.82, 0.9, at.y + 0.1 * smooth(0.2, 0.5, -at.z));
    const rump = smooth(0.565, 0.585, at.z) * (1 - smooth(0.615, 0.63, at.z)) * smooth(0.6, 0.7, at.y);
    const belly = 0.35 * (1 - smooth(0.5, 0.66, at.y));
    return mixRgb(mixRgb(COAT, DARK, Math.max(line * 0.9, belly)), CREAM, rump);
  };
  const leg = (slices: readonly Slice[], x: number): BufferGeometry[] => [-1, 1].map((side) => tube(slices, (t) => side * (x - 0.02 * t), 9, (at) => {
    // White socks over dark hooves, as if it had stepped into milk.
    const sock = smooth(0.045, 0.055, at.y) * (1 - smooth(0.075, 0.09, at.y));
    return mixRgb(mixRgb(COAT, DARK, 0.25 + 0.65 * (1 - smooth(0.2, 0.62, at.y))), CREAM, sock * 0.85);
  }));
  const fore: Slice[] = [[0.8, -0.34, 0.03, 0.07], [0.68, -0.36, 0.066, 0.1], [0.5, -0.365, 0.046, 0.058], [0.385, -0.37, 0.036, 0.043], [0.33, -0.37, 0.031, 0.036], [0.18, -0.365, 0.022, 0.026], [0.09, -0.365, 0.026, 0.031], [0.045, -0.38, 0.03, 0.038], [0, -0.39, 0.034, 0.046]];
  const hind: Slice[] = [[0.84, 0.44, 0.03, 0.09], [0.7, 0.45, 0.082, 0.145], [0.54, 0.45, 0.058, 0.095], [0.42, 0.5, 0.038, 0.052], [0.33, 0.535, 0.03, 0.037], [0.18, 0.5, 0.023, 0.028], [0.09, 0.49, 0.027, 0.032], [0.045, 0.475, 0.031, 0.038], [0, 0.465, 0.034, 0.046]];
  const tail: Slice[] = [[0.82, 0.62, 0.022, 0.024], [0.76, 0.675, 0.024, 0.024], [0.66, 0.69, 0.02, 0.02], [0.57, 0.685, 0.008, 0.008]];
  return join([
    tube(trunk, () => 0, 16, coat), ...leg(fore, 0.105), ...leg(hind, 0.115),
    tube(tail, () => 0, 7, (at) => (at.y > 0.73 ? COAT : at.y > 0.655 ? CREAM : DARK)),
  ]);
}

/** Head and horns, turning about the top of the neck. */
function headShape(): BufferGeometry {
  const skull: Slice[] = [[-0.03, 0.06, 0.045, 0.06], [0.03, 0.035, 0.062, 0.078], [0.045, -0.04, 0.066, 0.078], [0.02, -0.12, 0.054, 0.064], [-0.015, -0.2, 0.04, 0.05], [-0.045, -0.27, 0.034, 0.041], [-0.06, -0.315, 0.028, 0.032], [-0.064, -0.335, 0.012, 0.014]];
  const parts = [tube(skull, () => 0, 14, (at) => {
    const chin = smooth(0.035, 0.055, -at.y - 0.18 * -at.z + 0.012) * smooth(0.14, 0.2, -at.z);
    const nose = smooth(0.295, 0.312, -at.z);
    return mixRgb(mixRgb(mixRgb(COAT, DARK, 0.45 * smooth(0.02, 0.1, at.y)), CREAM, chin * 0.9), DARK, nose);
  })];
  const horn: Slice[] = [[0.09, 0, 0.017, 0.02], [0.2, 0.035, 0.0145, 0.0165], [0.33, 0.085, 0.0115, 0.0125], [0.46, 0.15, 0.008, 0.0085], [0.58, 0.225, 0.0025, 0.0025]];
  const ear: Slice[] = [[0.045, 0.045, 0.012, 0.02], [0.075, 0.075, 0.012, 0.038], [0.1, 0.11, 0.009, 0.03], [0.115, 0.14, 0.003, 0.006]];
  for (const side of [-1, 1]) {
    parts.push(
      tube(horn, (t) => side * (0.03 + 0.045 * t), 7, (at) => mixRgb(DARK, linear('#5a4636'), smooth(0.35, 0.58, at.y) * 0.5)),
      tube(ear, (t) => side * (0.055 + 0.075 * t), 8, (at) => mixRgb(COAT, DARK, smooth(0.08, 0.14, at.z) * 0.6)),
      // The marks it is known by: a stripe over the eye, and spots on the cheek and beside the nose.
      ball(side * 0.05, 0.072, -0.075, 0.009, 0.011, 0.042, CREAM), ball(side * 0.046, -0.005, -0.115, 0.01, 0.017, 0.024, CREAM), ball(side * 0.034, -0.022, -0.2, 0.008, 0.013, 0.022, CREAM),
      ball(side * 0.061, 0.043, -0.082, 0.011, 0.015, 0.017, linear('#0a0706')),
    );
  }
  return join(parts);
}

/** Larger than life, so that it is seen from a fast car. */
const SCALE = 1.5;
const NECK = new Vector3(0, 1.12, -0.685);

export class Saola {
  readonly root = new Group();
  private readonly head: Mesh;
  private readonly body: Mesh;
  private turn = 0;
  private nod = 0;
  private clock = 0;
  private readonly to = new Vector3();

  constructor() {
    const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.72 });
    material.userData.snowless = true;
    this.body = new Mesh(bodyShape(), material);
    this.head = new Mesh(headShape(), material);
    this.head.position.copy(NECK);
    for (const mesh of [this.body, this.head]) mesh.castShadow = mesh.receiveShadow = true;
    this.root.add(this.body, this.head);
    this.root.scale.setScalar(SCALE);
    this.root.visible = false;
  }

  /** Puts it on the ground, facing `yaw`. */
  place(x: number, y: number, z: number, yaw: number): void {
    this.root.position.set(x, y, z);
    this.root.rotation.y = yaw;
    this.root.visible = true;
    this.turn = 0;
  }

  hide(): void {
    this.root.visible = false;
  }

  /** It breathes, and follows whoever comes with its eyes. */
  update(dt: number, watched: Vector3): void {
    if (!this.root.visible) return;
    this.clock += dt;
    this.root.worldToLocal(this.to.copy(watched)).sub(NECK);
    const yaw = Math.atan2(-this.to.x, -this.to.z);
    const want = Math.max(-1.35, Math.min(1.35, yaw));
    const pitch = Math.max(-0.3, Math.min(0.3, Math.atan2(this.to.y, Math.hypot(this.to.x, this.to.z))));
    const k = 1 - Math.exp(-4 * dt);
    this.turn += (want - this.turn) * k;
    this.nod += (pitch + 0.03 * Math.sin(this.clock * 1.3) - this.nod) * k;
    this.head.rotation.set(this.nod, this.turn, 0, 'YXZ');
    this.body.scale.x = 1 + 0.012 * Math.sin(this.clock * 2.1);
  }

  dispose(): void {
    this.root.removeFromParent();
    this.body.geometry.dispose();
    this.head.geometry.dispose();
    (this.body.material as Material).dispose();
  }
}
