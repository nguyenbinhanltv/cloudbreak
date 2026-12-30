import { BufferAttribute, BufferGeometry, Color, IcosahedronGeometry, MeshStandardMaterial, Vector3 } from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRandom } from '../../world/road/noise';

/** Linear colour of fresh snow, the same as in the snow shader of the land. */
export const WHITE = [0.8, 0.83, 0.87] as const;
/** Snow in its own shade: light has gone through it and come out blue. */
const SHADE = [0.42, 0.52, 0.68] as const;

type Rgb = readonly [number, number, number];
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
