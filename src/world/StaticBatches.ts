import {
  BufferAttribute,
  BufferGeometry,
  Frustum,
  Matrix3,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Sphere,
  Vector3,
  type Box3,
  type Camera,
  type Group,
  type Material,
  type Object3D,
  type WebGLRenderer,
} from 'three';

/** How large the parts are that are left out on their own when they are not in the picture. */
export interface Grain {
  triangles: number;
  /** Metres. */
  width: number;
}
const GRAIN: Grain = { triangles: 700, width: 90 };

/** A stretch of the common index, with the ball around it. */
interface Part {
  start: number;
  count: number;
  x: number;
  y: number;
  z: number;
  r: number;
}

/** One mesh of the place. It stays where it is in the tree, out of the renderer's sight, and keeps saying what is to be seen of it. */
interface Member {
  mesh: Mesh;
  /** The groups above it, whose `visible` and layers count as well. */
  above: Object3D[];
  first: number;
  indices: number;
  parts: Part[];
}

type Typed = Float32Array | Int8Array | Uint8Array | Int16Array | Uint16Array | Int32Array | Uint32Array;

const frustum = new Frustum();
const matrix = new Matrix4();
const ball = new Sphere();

/**
 * Many still meshes drawn with one call. The BatchedMesh of three.js needs two more textures for every material it wears,
 * for the places of its parts, and the ground has none to spare on a phone. Nothing moves here, so the bounds stand in the
 * world and the shader needs to know nothing: three.js sets everything up and draws an empty range, and then the visible
 * stretches of the index follow in one multi-draw call with the same state.
 */
class Pack extends Mesh {
  readonly list: Member[] = [];
  private readonly starts: Int32Array;
  private readonly counts: Int32Array;
  private draws = 0;

  constructor(
    geometry: BufferGeometry,
    material: Material,
    most: number,
    /** Draws only into the shadow map. */
    private readonly casterOnly = false,
  ) {
    super(geometry, material);
    this.starts = new Int32Array(most);
    this.counts = new Int32Array(most);
    // The parts are tested one by one.
    this.frustumCulled = false;
    this.matrixAutoUpdate = false;
  }

  override raycast(): void {
    // Nothing is picked in a race.
  }

  override onBeforeRender = (_r: unknown, _s: unknown, camera: Camera): void => this.sift(camera, false);
  override onBeforeShadow = (_r: unknown, _o: unknown, _c: unknown, light: Camera): void => this.sift(light, true);
  override onAfterRender = (renderer: WebGLRenderer): void => this.draw(renderer);
  override onAfterShadow = (renderer: WebGLRenderer): void => this.draw(renderer);

  /** Lists the stretches of the index that are in the picture. Neighbours become one. */
  private sift(camera: Camera, shadow: boolean): void {
    const { starts, counts } = this;
    let n = 0;
    let end = -1;
    if (shadow || !this.casterOnly) {
      frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
      for (const { mesh, first, indices, parts } of this.list) {
        const { start, count } = (shadow && (mesh.userData.casts as { start: number; count: number } | undefined)) || mesh.geometry.drawRange;
        const from = first + start;
        const to = first + Math.min(indices, start + count);
        for (const p of parts) {
          const a = Math.max(from, p.start);
          const b = Math.min(to, p.start + p.count);
          if (a >= b) continue;
          ball.center.set(p.x, p.y, p.z);
          ball.radius = p.r;
          if (!frustum.intersectsSphere(ball)) continue;
          if (a === end) counts[n - 1] += b - a;
          else {
            starts[n] = a * 4;
            counts[n++] = b - a;
          }
          end = b;
        }
      }
    }
    this.draws = n;
    // An empty range makes three.js set up everything and count one call, a negative one makes it leave at once.
    this.geometry.setDrawRange(0, n ? 0 : -1);
  }

  private draw(renderer: WebGLRenderer): void {
    const { starts, counts, draws } = this;
    if (!draws) return;
    const gl = renderer.getContext();
    const many = renderer.extensions.get('WEBGL_multi_draw') as MultiDraw | null;
    if (many) many.multiDrawElementsWEBGL(gl.TRIANGLES, counts, 0, gl.UNSIGNED_INT, starts, 0, draws);
    let sum = 0;
    for (let i = 0; i < draws; i++) {
      sum += counts[i];
      if (!many) gl.drawElements(gl.TRIANGLES, counts[i], gl.UNSIGNED_INT, starts[i]);
    }
    const { render } = renderer.info;
    render.triangles += sum / 3;
    if (!many) render.calls += draws;
    this.draws = 0;
  }
}

interface MultiDraw {
  multiDrawElementsWEBGL(mode: number, counts: Int32Array, countsOffset: number, type: number, offsets: Int32Array, offsetsOffset: number, drawCount: number): void;
}

/** Meshes with the same kind of vertices share one set of buffers, whatever they are made of. */
interface Pool {
  root: Object3D;
  members: Member[];
  geometry: BufferGeometry;
  packs: Map<string, Pack>;
  most: number;
}

const layoutOf = (g: BufferGeometry): string =>
  Object.keys(g.attributes)
    .sort()
    .map((name) => {
      const { array, itemSize, normalized } = g.attributes[name] as BufferAttribute;
      return `${name}:${itemSize}:${array.constructor.name}:${normalized}`;
    })
    .join();

/** Cuts a stretch of the index where the triangles have wandered too far from its first one. Neighbours in the index lie close together. */
export function cutParts(index: ArrayLike<number>, from: number, count: number, position: ArrayLike<number>, grain: Grain): Part[] {
  const parts: Part[] = [];
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  const wider = [0, 0, 0, 0, 0, 0];
  let start = from;
  const close = (end: number): void => {
    if (end <= start) return;
    const [x, y, z] = [(box[0] + box[3]) / 2, (box[1] + box[4]) / 2, (box[2] + box[5]) / 2];
    let r = 0;
    for (let k = start; k < end; k++) {
      const v = index[k] * 3;
      r = Math.max(r, (position[v] - x) ** 2 + (position[v + 1] - y) ** 2 + (position[v + 2] - z) ** 2);
    }
    parts.push({ start, count: end - start, x, y, z, r: Math.sqrt(r) + 0.01 });
    start = end;
    box.fill(Infinity, 0, 3).fill(-Infinity, 3);
  };
  for (let t = from; t < from + count; t += 3) {
    for (let a = 0; a < 3; a++) {
      const [p, q, r] = [position[index[t] * 3 + a], position[index[t + 1] * 3 + a], position[index[t + 2] * 3 + a]];
      wider[a] = Math.min(box[a], p, q, r);
      wider[a + 3] = Math.max(box[a + 3], p, q, r);
    }
    if (t > start && ((t - start) / 3 >= grain.triangles || Math.max(wider[3] - wider[0], wider[5] - wider[2]) > grain.width)) {
      close(t);
      t -= 3;
      continue;
    }
    for (let a = 0; a < 6; a++) box[a] = wider[a];
  }
  close(from + count);
  return parts;
}

const byPosition = (g: BufferGeometry): BufferAttribute => g.attributes.position as BufferAttribute;

/**
 * Low: the still meshes of the place, packed so that everything made of one material is a single draw call.
 *
 * A system marks its group with `userData.still`: nothing below it ever moves. In place of `true` it may say how large the
 * parts are that are tested on their own (`Grain`). It goes on as if nothing had happened: `visible`, layers, draw range and
 * material of its meshes keep their meaning, they are only no longer drawn one by one. A mesh with hooks of its own is left
 * alone. Marks on a mesh: `casts` = the stretch of its index that throws a shadow, `levels` = its draw range moves between
 * levels of detail, `anyOrder` = transparent, but the order does not show.
 */
export class StaticBatches {
  private readonly pools: Pool[] = [];
  private readonly own: { dispose(): void }[] = [];

  constructor(scene: Object3D) {
    scene.updateMatrixWorld(true);
    const roots: Object3D[] = [];
    const walk = (object: Object3D): void => {
      if (object.userData.still) roots.push(object);
      else for (const child of object.children) walk(child);
    };
    walk(scene);
    for (const root of roots) this.pack(root as Group, root.userData.still);
  }

  private pack(root: Group, still: boolean | Partial<Grain>): void {
    const pools = new Map<string, Mesh[]>();
    const walk = (object: Object3D): void => {
      if (object.userData.moving) return;
      const mesh = object as Mesh & { isInstancedMesh?: boolean; isBatchedMesh?: boolean; isSkinnedMesh?: boolean };
      if (mesh.isMesh && !mesh.isInstancedMesh && !mesh.isBatchedMesh && !mesh.isSkinnedMesh && packable(mesh)) {
        const key = layoutOf(mesh.geometry);
        const list = pools.get(key) ?? [];
        list.push(mesh);
        pools.set(key, list);
      }
      for (const child of object.children) walk(child);
    };
    walk(root);
    const grain = { ...GRAIN, ...(typeof still === 'object' ? still : null) };
    for (const meshes of pools.values()) if (meshes.length > 1) this.pools.push(this.merge(root, meshes, grain));
  }

  private merge(root: Group, meshes: Mesh[], grain: Grain): Pool {
    // Several meshes may show different stretches of the same buffers.
    const vertices = new Map<string, number>();
    const indices = new Map<string, number>();
    const keyOf = (m: Mesh): string => `${ids(byPosition(m.geometry))}|${still(m) ? '' : m.uuid}`;
    let vertexCount = 0;
    let indexCount = 0;
    for (const m of meshes) {
      const key = keyOf(m);
      const { count } = byPosition(m.geometry);
      if (!vertices.has(key)) {
        vertices.set(key, vertexCount);
        vertexCount += count;
      }
      const strip = `${key}|${ids(m.geometry.index ?? byPosition(m.geometry))}`;
      if (!indices.has(strip)) {
        indices.set(strip, indexCount);
        indexCount += m.geometry.index?.count ?? count;
      }
    }
    const geometry = new BufferGeometry();
    const [first] = meshes;
    const target = new Map<string, Typed>();
    for (const [name, a] of Object.entries(first.geometry.attributes)) {
      const { array, itemSize, normalized } = a as BufferAttribute;
      const all = new (array.constructor as new (n: number) => Typed)(vertexCount * itemSize);
      target.set(name, all);
      geometry.setAttribute(name, new BufferAttribute(all, itemSize, normalized));
    }
    const index = new Uint32Array(indexCount);
    geometry.setIndex(new BufferAttribute(index, 1));
    const done = new Set<string>();
    const members: Member[] = [];
    const cut = new Map<string, Part[]>();
    let most = 1;
    for (const mesh of meshes) {
      const g = mesh.geometry;
      const key = keyOf(mesh);
      const base = vertices.get(key)!;
      const { count } = byPosition(g);
      if (!done.has(key)) {
        done.add(key);
        for (const [name, all] of target) {
          const a = g.attributes[name] as BufferAttribute;
          all.set((a.array as Typed).subarray(0, count * a.itemSize), base * a.itemSize);
        }
        if (!still(mesh)) move(geometry, base, count, mesh.matrixWorld);
      }
      const strip = `${key}|${ids(g.index ?? byPosition(g))}`;
      const at = indices.get(strip)!;
      const length = g.index?.count ?? count;
      if (!done.has(strip)) {
        done.add(strip);
        for (let k = 0; k < length; k++) index[at + k] = base + (g.index ? g.index.getX(k) : k);
      }
      // Only what this mesh may ever show: its draw range, or everything where it swaps between levels of detail.
      const whole = mesh.userData.levels || g.drawRange.count === Infinity;
      const [from, n] = whole ? [0, length] : [g.drawRange.start, Math.min(length - g.drawRange.start, g.drawRange.count)];
      const cutKey = `${strip}|${from}|${n}`;
      let parts = cut.get(cutKey);
      if (!parts) cut.set(cutKey, (parts = cutParts(index, at + from, n, target.get('position')!, grain)));
      most += parts.length;
      const above: Object3D[] = [];
      for (let o: Object3D | null = mesh.parent; o && o !== root.parent; o = o.parent) above.push(o);
      members.push({ mesh, above, first: at, indices: length, parts });
    }
    geometry.boundingSphere = new Sphere(new Vector3(), 1e5);
    this.own.push(geometry);
    const pool: Pool = { root, members, geometry, packs: new Map(), most };
    // Out of the renderer's way: the meshes keep their parent, but the parent no longer knows them.
    const sights = new Map<Object3D, Mesh[]>();
    for (const { mesh } of members) {
      const parent = mesh.parent!;
      parent.children.splice(parent.children.indexOf(mesh), 1);
      // What stands together is hidden together: one line of sight serves a whole stretch of the road.
      const what = parent === root ? mesh : parent;
      sights.set(what, [...(sights.get(what) ?? []), mesh]);
      // A mesh that shows a stretch of common buffers has brought its own bounds.
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      release(mesh.geometry);
    }
    root.userData.sights = [...((root.userData.sights as [Object3D, Box3][] | undefined) ?? []), ...[...sights].map(([what, list]) => {
      const box = list[0].geometry.boundingBox!.clone().applyMatrix4(list[0].matrixWorld);
      for (const m of list.slice(1)) box.union(m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld));
      return [what, box];
    })];
    return pool;
  }

  private packFor(pool: Pool, mesh: Mesh, casterOnly: boolean): Pack {
    const material = mesh.material as Material;
    const key = casterOnly ? `shadow ${material.shadowSide ?? material.side}` : `${material.id} ${mesh.renderOrder}`;
    let pack = pool.packs.get(key);
    if (!pack) {
      let wear = material;
      if (casterOnly) {
        wear = new MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: material.side });
        wear.shadowSide = material.shadowSide;
        this.own.push(wear);
      }
      pack = new Pack(pool.geometry, wear, pool.most, casterOnly);
      pack.name = casterOnly ? 'packed shadow' : `packed ${material.name || mesh.name}`;
      pack.renderOrder = casterOnly ? 0 : mesh.renderOrder;
      pack.castShadow = casterOnly;
      pack.receiveShadow = !casterOnly;
      pack.userData.alwaysVisible = true;
      pool.root.add(pack);
      pool.packs.set(key, pack);
    }
    return pack;
  }

  /** After everybody has decided what is to be seen. */
  update(): void {
    for (const pool of this.pools) {
      for (const pack of pool.packs.values()) pack.list.length = 0;
      for (const member of pool.members) {
        const { mesh, above } = member;
        if (!mesh.visible || !mesh.layers.mask || above.some((o) => !o.visible || !o.layers.mask)) continue;
        this.packFor(pool, mesh, false).list.push(member);
        if (mesh.castShadow) this.packFor(pool, mesh, true).list.push(member);
      }
      for (const pack of pool.packs.values()) pack.visible = pack.list.length > 0;
    }
  }

  dispose(): void {
    for (const pool of this.pools) for (const pack of pool.packs.values()) pack.removeFromParent();
    this.pools.length = 0;
    for (const o of this.own) o.dispose();
    this.own.length = 0;
  }
}

const numbers = new WeakMap<object, number>();
let next = 0;
function ids(o: object): number {
  if (!numbers.has(o)) numbers.set(o, ++next);
  return numbers.get(o)!;
}

const identity = new Matrix4();
const still = (m: Mesh): boolean => m.matrixWorld.equals(identity);

function packable(mesh: Mesh): boolean {
  const { material, geometry } = mesh;
  if (Array.isArray(material) || (material.transparent && !mesh.userData.anyOrder) || mesh.customDepthMaterial) return false;
  // What throws the shadow of single leaves or pales needs its own material for that.
  if (mesh.castShadow && (material.alphaTest > 0 || material.alphaToCoverage)) return false;
  if (Object.hasOwn(mesh, 'onBeforeRender') || (Object.hasOwn(mesh, 'onBeforeShadow') && !mesh.userData.casts)) return false;
  if (geometry.userData.unpacked || Object.keys(geometry.morphAttributes).length || (geometry as { isInstancedBufferGeometry?: boolean }).isInstancedBufferGeometry) return false;
  return Object.values(geometry.attributes).every((a) => !(a as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute);
}

/** Puts vertices where the mesh stood. */
function move(g: BufferGeometry, from: number, count: number, to: Matrix4): void {
  const v = new Vector3();
  const turn = new Matrix3().getNormalMatrix(to);
  const position = g.attributes.position as BufferAttribute;
  const normal = g.attributes.normal as BufferAttribute | undefined;
  for (let i = from; i < from + count; i++) {
    v.fromBufferAttribute(position, i).applyMatrix4(to);
    position.setXYZ(i, v.x, v.y, v.z);
    if (!normal) continue;
    v.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize();
    normal.setXYZ(i, v.x, v.y, v.z);
  }
}

/** The numbers live in the pack now. Bounds and draw range stay, for the systems that go by them. */
function release(g: BufferGeometry): void {
  g.setIndex(null);
  for (const name of Object.keys(g.attributes)) g.deleteAttribute(name);
}
