import { BufferAttribute, BufferGeometry, Matrix3, Matrix4, Vector3, type Mesh, type Object3D } from 'three';
import { GLASS } from './glass';
import { LAMP } from './lamps';
import { lookIndex } from './looks';
import { MOVE_BITS, MOVE_COUNT, type Hinge } from './moves';
import type { Move } from '../../config/VehicleConfig';

/** 0 everything, 1 no glass and calipers of their own, 2 a single solid body whose wheels stand still. */
export type Detail = 0 | 1 | 2;

/**
 * One level of detail as a handful of buffers. Triangles are grouped by shader, not by material: the material names
 * of the GLB end up as a number per vertex, so a complete car takes about a dozen draw calls and a distant one two.
 */
export interface CarGeometry {
  paint: BufferGeometry | null;
  parts: BufferGeometry | null;
  glass: BufferGeometry | null;
  lamps: BufferGeometry | null;
  /** What moves on the body, in the order of the numbers its vertices carry. */
  hinges: Hinge[];
  /** FL, FR, RL, RR, in the space of the wheel centre. */
  wheels: (BufferGeometry | null)[];
  /** The same wheels without spokes, for speeds at which those would flicker. */
  fastWheels: (BufferGeometry | null)[];
  /** What the eye sees of the spokes then: a thin veil. One per wheel, turning with it, or a single one for the car. */
  veils: BufferGeometry[];
  calipers: (BufferGeometry | null)[];
  wheelAt: Vector3[];
  /** Left, right. */
  exhausts: [Vector3, Vector3];
  tails: [Vector3, Vector3];
  triangles: number;
}

export const CORNERS = ['FL', 'FR', 'RL', 'RR'] as const;
const LAMPS: Record<string, number> = { taillight: LAMP.tail, brakelight: LAMP.brake, headlight: LAMP.head };

/** Collects triangles in one space and turns them into a compact geometry. */
class Batch {
  private readonly items: { mesh: Mesh; matrix: Matrix4; look: number; mirrorU: boolean; mouth: number; slot: number }[] = [];

  /** `mirrorU` turns lettering round for the left wheels; `mouth` is the z of an exhaust's opening, from which depth is measured; `slot` the number of the moving part, 0 for none. */
  add(mesh: Mesh, matrix: Matrix4, look: number, { mirrorU = false, mouth = NaN, slot = 0 } = {}): void {
    this.items.push({ mesh, matrix: matrix.clone(), look: look + slot * MOVE_BITS, mirrorU, mouth, slot });
  }

  build(): BufferGeometry | null {
    let vertices = 0;
    let indices = 0;
    for (const { mesh } of this.items) {
      const { position } = mesh.geometry.attributes;
      vertices += position.count;
      indices += mesh.geometry.index?.count ?? position.count;
    }
    if (!indices) return null;
    const spokes: number[] = [];
    const positions = new Float32Array(vertices * 3);
    const normals = new Int16Array(vertices * 4);
    const uvs = new Float32Array(vertices * 2);
    const info = new Uint8Array(vertices * 4);
    const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
    const p = new Vector3();
    const rotation = new Matrix3();
    let v = 0;
    let i = 0;
    for (const { mesh, matrix, look, mirrorU, mouth } of this.items) {
      const { position, normal, uv, color } = mesh.geometry.attributes;
      const base = v;
      rotation.getNormalMatrix(matrix);
      for (let k = 0; k < position.count; k++, v++) {
        p.fromBufferAttribute(position, k).applyMatrix4(matrix).toArray(positions, v * 3);
        const extra = Number.isNaN(mouth) ? (color?.getY(k) ?? 1) : Math.min(1, Math.max(0, (mouth - p.z) / 0.15));
        p.fromBufferAttribute(normal, k).applyMatrix3(rotation).normalize();
        normals[v * 4] = Math.round(p.x * 32767);
        normals[v * 4 + 1] = Math.round(p.y * 32767);
        normals[v * 4 + 2] = Math.round(p.z * 32767);
        if (uv) {
          uvs[v * 2] = mirrorU ? -uv.getX(k) : uv.getX(k);
          uvs[v * 2 + 1] = uv.getY(k);
        }
        info[v * 4] = look;
        info[v * 4 + 1] = Math.round((color ? color.getX(k) : 1) * 255);
        info[v * 4 + 2] = Math.round(extra * 255);
        info[v * 4 + 3] = Math.round((color?.getZ(k) ?? 1) * 255);
      }
      const source = mesh.geometry.index;
      const count = source?.count ?? position.count;
      const flip = matrix.determinant() < 0;
      for (let k = 0; k < count; k += 3, i += 3) {
        const a = source ? source.getX(k) : k;
        const b = source ? source.getX(k + 1) : k + 1;
        const c = source ? source.getX(k + 2) : k + 2;
        if (color?.itemSize === 4 && color.getW(a) < 0.5) {
          spokes.push(base + a, base + (flip ? c : b), base + (flip ? b : c));
          i -= 3;
          continue;
        }
        index[i] = base + a;
        index[i + 1] = base + (flip ? c : b);
        index[i + 2] = base + (flip ? b : c);
      }
    }
    // Spokes come last, so that a shorter draw range leaves them out.
    index.set(spokes, i);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new BufferAttribute(normals, 4, true));
    geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
    geometry.setAttribute('aInfo', new BufferAttribute(info, 4));
    geometry.setIndex(new BufferAttribute(index, 1));
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    geometry.userData.solid = i;
    return geometry;
  }
}

/** A wheel that shares all buffers with `wheel` but stops before the spokes. */
function withoutSpokes(wheel: BufferGeometry | null): BufferGeometry | null {
  if (!wheel) return null;
  const fast = new BufferGeometry();
  for (const [name, attribute] of Object.entries(wheel.attributes)) fast.setAttribute(name, attribute);
  fast.setIndex(wheel.index);
  fast.boundingSphere = wheel.boundingSphere;
  fast.setDrawRange(0, wheel.userData.solid as number);
  return fast;
}

const SECTORS = 32;
/** Pairs of spokes round a wheel, the first one pointing up. */
const PAIRS = 5;

/**
 * Discs that follow the front of the spokes. Each vertex knows between which two angles beside the middle of its pair a
 * spoke stands, so that the shader can smear the spokes over any turn. The angle in `uv.x` counts pairs; `uv.y` is 1
 * where the disc itself does not turn and is always drawn completely smeared.
 */
function veil(wheels: readonly { wheel: BufferGeometry; at: Vector3 | null; out: number }[], rings: number): BufferGeometry {
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], info: number[] = [], index: number[] = [];
  for (const { wheel, at, out } of wheels) {
    const { position } = wheel.attributes;
    const order = wheel.index!;
    const spokes: { r: number; x: number; a: number }[] = [];
    for (let k = wheel.userData.solid as number; k < order.count; k++) {
      const v = order.getX(k);
      const y = position.getY(v), z = position.getZ(v);
      const turn = (Math.atan2(z, y) / (Math.PI * 2)) * PAIRS;
      spokes.push({ r: Math.hypot(y, z), x: position.getX(v) * out, a: Math.abs(turn - Math.round(turn)) });
    }
    const inner = Math.min(...spokes.map((p) => p.r)), step = (Math.max(...spokes.map((p) => p.r)) - inner) / (rings - 1);
    const rows: { r: number; x: number; from: number; to: number }[] = [];
    for (let j = 0; j < rings; j++) {
      const r = inner + step * j;
      const near = spokes.filter((p) => Math.abs(p.r - r) <= step / 2);
      const angles = near.map((p) => p.a);
      rows.push(near.length ? { r, x: Math.max(...near.map((p) => p.x)), from: Math.min(...angles), to: Math.max(...angles) } : { ...rows[j - 1], r });
    }
    const first = positions.length / 3;
    rows.forEach((row, j) => {
      const slope = (rows[Math.min(rings - 1, j + 1)].x - rows[Math.max(0, j - 1)].x) / (2 * step);
      const flat = 1 / Math.hypot(1, slope);
      for (let i = 0; i <= SECTORS; i++) {
        const a = (i / SECTORS) * Math.PI * 2;
        const y = Math.cos(a), z = Math.sin(a);
        positions.push((at?.x ?? 0) + row.x * out, (at?.y ?? 0) + y * row.r, (at?.z ?? 0) + z * row.r);
        normals.push(out * flat, -slope * y * flat, -slope * z * flat);
        uvs.push((i / SECTORS) * PAIRS, at ? 1 : 0);
        info.push(GLASS.veil, Math.round(row.from * 255), Math.round(row.to * 255), 0);
      }
    });
    const row = SECTORS + 1;
    for (let j = 0; j < rings - 1; j++) {
      for (let i = 0; i < SECTORS; i++) {
        const a = first + j * row + i, b = a + row;
        if (out > 0) index.push(a, b, a + 1, a + 1, b, b + 1);
        else index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setAttribute('aInfo', new BufferAttribute(new Uint8Array(info), 4));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

/** Reads the node hierarchy of a car model. Pivots come from the named nodes, the triangles may hang anywhere below. */
export function assemble(scene: Object3D, detail: Detail, moves: readonly Move[] = []): CarGeometry {
  const root = scene.getObjectByName('CarRoot') ?? scene;
  root.updateWorldMatrix(true, true);
  const toCar = root.matrixWorld.clone().invert();
  const matrix = new Matrix4();
  const paint = new Batch(), parts = new Batch(), glass = new Batch(), lamps = new Batch();
  const wheels = CORNERS.map(() => new Batch());
  const calipers = CORNERS.map(() => new Batch());

  const pivot = (name: string, fallback: Vector3): Vector3 => {
    const node = root.getObjectByName(name);
    return node ? new Vector3().setFromMatrixPosition(node.matrixWorld).applyMatrix4(toCar) : fallback;
  };
  const wheelAt = CORNERS.map((c, i) => pivot(`Wheel_${c}`, new Vector3(i % 2 ? 0.82 : -0.82, 0.35, i < 2 ? -1.35 : 1.35)));
  const hinges: Hinge[] = [];
  /** Numbers of the nodes that move; the others that `moves` names are not in this model. */
  const slots = new Map<string, number>();
  for (const move of moves) {
    for (const [name, side] of [[move.node, 1], [`${move.node}_R`, 1], [`${move.node}_L`, -1]] as const) {
      if (!root.getObjectByName(name) || hinges.length === MOVE_COUNT) continue;
      hinges.push({ move, at: pivot(name, new Vector3()), side });
      slots.set(name, hinges.length);
    }
  }

  const each = (name: string, at: Vector3 | null, visit: (mesh: Mesh, material: string, matrix: Matrix4) => void): void => {
    root.getObjectByName(name)?.traverse((node) => {
      const mesh = node as Mesh;
      if (!mesh.isMesh) return;
      matrix.multiplyMatrices(toCar, mesh.matrixWorld);
      if (at) matrix.premultiply(new Matrix4().makeTranslation(-at.x, -at.y, -at.z));
      const { material } = mesh;
      visit(mesh, (Array.isArray(material) ? material[0] : material).name, matrix);
    });
  };
  const sort = (mesh: Mesh, name: string, m: Matrix4, slot = 0): void => {
    if (name in LAMPS) lamps.add(mesh, m, LAMPS[name], { slot });
    else if (name === 'lens') {
      if (detail === 0) glass.add(mesh, m, GLASS.lens, { slot });
    } else (name === 'paint' && detail < 2 ? paint : parts).add(mesh, m, lookIndex(name), { slot });
  };

  // The brake lights come before the tail lights, whose soft edges blend with them.
  for (const name of ['Body', 'Interior', 'Headlights', 'BrakeLights', 'TailLights', 'Carbon']) {
    each(name, null, (mesh, material, m) => sort(mesh, material, m));
  }
  each('Glass', null, (mesh, _, m) => (detail === 0 ? glass.add(mesh, m, GLASS.window) : parts.add(mesh, m, lookIndex('glass'))));
  for (const name of ['Exhaust_L', 'Exhaust_R']) {
    const mouth = pivot(name, new Vector3()).z;
    each(name, null, (mesh, material, m) => parts.add(mesh, m, lookIndex(material), { mouth }));
  }
  for (const name of new Set(['Spoiler', ...slots.keys()])) each(name, null, (mesh, material, m) => sort(mesh, material, m, slots.get(name)));
  CORNERS.forEach((corner, i) => {
    const solid = detail === 2;
    each(`Wheel_${corner}`, solid ? null : wheelAt[i], (mesh, material, m) =>
      (solid ? parts : wheels[i]).add(mesh, m, lookIndex(material === 'rubber' ? 'tyre' : material), { mirrorU: i % 2 === 0 }));
    each(`Caliper_${corner}`, detail === 0 ? wheelAt[i] : null, (mesh, material, m) =>
      (detail === 0 ? calipers[i] : parts).add(mesh, m, lookIndex(material)));
  });

  const built = {
    paint: paint.build(), parts: parts.build(), glass: glass.build(), lamps: lamps.build(),
    wheels: wheels.map((w) => w.build()), calipers: calipers.map((c) => c.build()),
  };
  const turning = built.wheels.flatMap((wheel, i) =>
    wheel && (wheel.userData.solid as number) < wheel.index!.count ? [{ wheel, at: detail === 0 ? null : wheelAt[i], out: i % 2 ? 1 : -1 }] : []);
  const all = [built.paint, built.parts, built.glass, built.lamps, ...built.wheels, ...built.calipers];
  return {
    ...built,
    fastWheels: built.wheels.map(withoutSpokes),
    veils: !turning.length ? [] : detail === 0 ? turning.map((w) => veil([w], 8)) : [veil(turning, 4)],
    wheelAt,
    hinges,
    exhausts: [pivot('Exhaust_L', new Vector3(-0.2, 0.4, 2.2)), pivot('Exhaust_R', new Vector3(0.2, 0.4, 2.2))],
    tails: tailCentres(built.lamps),
    triangles: all.reduce((n, g) => n + (g?.index?.count ?? 0) / 3, 0),
  };
}

/** Middle of the rear face of the lights on each side. */
function tailCentres(lamps: BufferGeometry | null): [Vector3, Vector3] {
  const right = new Vector3();
  if (lamps) {
    const { position, aInfo } = lamps.attributes;
    const back = lamps.boundingBox!.max.z - 0.12;
    let n = 0;
    for (let i = 0; i < position.count; i++) {
      if (aInfo.getX(i) % MOVE_BITS !== LAMP.tail || position.getX(i) < 0.2 || position.getZ(i) < back) continue;
      right.x += position.getX(i);
      right.y += position.getY(i);
      right.z += position.getZ(i);
      n++;
    }
    if (n) right.divideScalar(n);
  }
  if (!right.z) right.set(0.6, 0.75, 2.15);
  return [new Vector3(-right.x, right.y, right.z), right];
}
