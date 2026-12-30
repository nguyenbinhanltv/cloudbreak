import { IcosahedronGeometry, Vector3, type Mesh, type Object3D } from 'three';
import { valueNoise } from '../road/noise';
import type { WorldContext } from '../types';

/** One level of detail of a rock in its own space: x along, y up, -z into the hill; metres. */
export interface Shape {
  position: Float32Array;
  normal: Float32Array;
  /** Occlusion, shelter, ridge, 1. */
  mask: Uint8Array;
  index: Uint32Array;
  /** Place in the pictures of the set, for models that have a map. */
  uv?: Float32Array;
}

/** Reads every `<name>_LOD<n>` of a model file. */
export async function loadShapes(ctx: WorldContext, path: string): Promise<Map<string, Shape[]>> {
  const out = new Map<string, Shape[]>();
  const scene = await ctx.assets.modelScene(path);
  if (!scene) return out;
  scene.updateMatrixWorld(true);
  scene.traverse((node: Object3D) => {
    const mesh = node as Mesh;
    const m = /^(.*)_LOD(\d)$/.exec(node.name);
    if (!mesh.isMesh || !m) return;
    const lods = out.get(m[1]) ?? [];
    lods[Number(m[2])] = readShape(mesh);
    out.set(m[1], lods);
  });
  return out;
}

/** Unpacks quantised attributes into plain metres. */
function readShape(mesh: Mesh): Shape {
  const g = mesh.geometry;
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const c = g.getAttribute('color');
  const position = new Float32Array(p.count * 3);
  const normal = new Float32Array(p.count * 3);
  const mask = new Uint8Array(p.count * 4).fill(255);
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).toArray(position, i * 3);
    v.fromBufferAttribute(n, i).transformDirection(mesh.matrixWorld).toArray(normal, i * 3);
    if (c) mask.set([c.getX(i) * 255, c.getY(i) * 255, c.getZ(i) * 255, 255], i * 4);
  }
  const shape: Shape = { position, normal, mask, index: Uint32Array.from(g.index!.array) };
  const map = g.getAttribute('uv');
  if (map) {
    shape.uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) shape.uv.set([map.getX(i), map.getY(i)], i * 2);
  }
  return shape;
}

/** A knobbly lump of about `radius` metres in place of a missing model. */
export function standIn(kind: number, radius: number): Shape[] {
  const [a, b, h] = [radius, radius * 0.7, radius * 0.75];
  return [4, 2, 1].map((detail) => {
    const g = new IcosahedronGeometry(1, detail);
    const p = g.getAttribute('position');
    const seed = kind * 17;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const k = 0.82 + 0.32 * valueNoise(x * 1.7 + seed + z, y * 1.7 + seed - z);
      // Flattened towards a block, so that it does not read as a ball.
      const f = k / Math.pow(Math.abs(x) ** 3.2 + Math.abs(y) ** 3.2 + Math.abs(z) ** 3.2, 1 / 3.2);
      p.setXYZ(i, x * f * a, y * f * h * 0.75 + h * 0.2, z * f * b);
    }
    g.computeVertexNormals();
    const mask = new Uint8Array(p.count * 4);
    for (let i = 0; i < p.count; i++) mask.set([220, 70, 128, 255], i * 4);
    const shape: Shape = {
      position: Float32Array.from(p.array), normal: Float32Array.from(g.getAttribute('normal').array), mask,
      index: Uint32Array.from({ length: p.count }, (_, i) => i),
    };
    g.dispose();
    return shape;
  });
}
