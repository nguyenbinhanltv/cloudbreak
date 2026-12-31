import { BufferAttribute, BufferGeometry, Color, IcosahedronGeometry, MeshStandardMaterial, Vector3 } from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRandom } from '../../world/road/noise';

/** Linear colour of fresh snow, the same as in the snow shader of the land. */
export const WHITE = [0.8, 0.83, 0.87] as const;
/** Snow in its own shade: light has gone through it and come out blue. */
const SHADE = [0.42, 0.52, 0.68] as const;

export type Rgb = readonly [number, number, number];
export const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Colours a geometry corner by corner. */
export function paint(g: BufferGeometry, tint: Rgb | ((at: Vector3) => Rgb)): BufferGeometry {
  const { position } = g.attributes;
  const color = new Float32Array(position.count * 3);
  const at = new Vector3();
  for (let i = 0; i < position.count; i++) color.set(typeof tint === 'function' ? tint(at.fromBufferAttribute(position, i)) : tint, i * 3);
  g.setAttribute('color', new BufferAttribute(color, 3));
  return g;
}

/** Joins parts that carry a colour of their own. */
export function join(parts: BufferGeometry[]): BufferGeometry {
  const plain = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(name)) g.deleteAttribute(name);
    return g;
  });
  const g = mergeGeometries(plain);
  for (const p of parts) p.dispose();
  return g;
}

/** A ball that was pushed about: the base of heaps, clods and stones. `lumps` is how far it leaves the ball. */
export function lump(detail: number, seed: number, lumps: number): BufferGeometry {
  const g = mergeVertices(new IcosahedronGeometry(1, detail).deleteAttribute('uv').deleteAttribute('normal'));
  const random = createRandom(seed);
  const waves = Array.from({ length: 6 }, () => ({
    k: new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize().multiplyScalar(1.6 + random() * 3.4), p: random() * 7, a: (0.4 + random() * 0.6) * lumps * 0.4,
  }));
  const { position } = g.attributes;
  const v = new Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    const r = 1 + waves.reduce((sum, { k, p, a }) => sum + a * Math.sin(v.dot(k) + p), 0);
    v.multiplyScalar(r);
    position.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** A heap of snow on the road, 1 m in radius: steep where it was pushed together, running out flat at its foot. */
export function heapShape(detail: number): BufferGeometry {
  const g = lump(detail, 71, 0.34);
  const { position } = g.attributes;
  const v = new Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    const up = Math.max(v.y, -0.12);
    const foot = 1 + 0.42 * Math.max(0, 1 - Math.max(0, up) * 2.6) ** 2;
    position.setXYZ(i, v.x * foot, up * 0.74, v.z * foot);
  }
  g.computeVertexNormals();
  return paint(g, (at) => mixRgb(SHADE, WHITE, Math.min(1, Math.max(0, at.y * 1.9 + 0.22))));
}

export const clodShape = (): BufferGeometry => paint(lump(1, 23, 0.5), (at) => mixRgb(SHADE, WHITE, Math.min(1, 0.62 + at.y * 0.5)));

/** Matt snow. The colours of the corners make its shades. */
export function snowMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 });
  m.userData.snowless = true;
  return m;
}

export const linear = (hex: string): Rgb => new Color(hex).toArray() as unknown as Rgb;

/** A slice through a limb: height and place along the animal, half its width and half its depth. */
export type Slice = readonly [y: number, z: number, w: number, h: number];

/** A tube along slices that lie in one plane. `x` says how far to the side each of them is. */
export function tube(slices: readonly Slice[], x: (t: number) => number, corners: number, tint: (at: Vector3) => Rgb): BufferGeometry {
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
