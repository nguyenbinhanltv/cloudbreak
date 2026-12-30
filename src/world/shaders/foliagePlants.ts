import { BufferAttribute, BufferGeometry, Matrix4, Uint8BufferAttribute, Vector3, type Mesh } from 'three';
import type { AssetManager } from '../../core/AssetManager';
import type { Habit, PlantKind } from '../plans/flora';

/**
 * The library of plants. Every kind belongs to a set in `foliageSets/`: models and leaf atlases built together by
 * `blender/environments/flora/build.sh <set>`. A track names the kinds it uses in its flora plan; nothing else is loaded.
 */

type Extra = Partial<Pick<PlantKind, 'picture' | 'filler' | 'tint' | 'reach' | 'middle' | 'glow'>>;

/** Short forms for the lists in `foliageSets/`. `folder` is the set's folder below models/flora and textures/flora. */
export function plantSet(folder: string) {
  const path = folder ? `${folder}/` : '';
  const files = (name: string, atlas: string): { model: string; atlas: string } => ({ model: `models/flora/${path}${name}.glb`, atlas: `textures/flora/${path}${atlas}` });
  return {
    /** Height, crown radius and the radius of a ball round everything, in metres. Trees go on as pictures. */
    tree: <const K extends string>(name: K, atlas: string, height: number, room: number, radius: number, o: Extra = {}): PlantKind<K> => ({
      name, ...files(name, atlas), habit: 'tree', height, room, radius, middle: height * 0.55, reach: [17.5, 48, 120], picture: true, ...o,
    }),
    /** Undergrowth, with the distances in metres at which its three meshes end. */
    low: <const K extends string>(name: K, atlas: string, habit: Exclude<Habit, 'tree'>, height: number, room: number, reach: PlantKind['reach'], o: Extra = {}): PlantKind<K> => ({
      name, ...files(name, atlas), habit, height, room, radius: Math.max(room * 1.5, height * 0.75), middle: height * (habit === 'hanging' ? -0.45 : 0.45), reach, picture: false, ...o,
    }),
  };
}

/** Some kinds of a set. */
export function pick<K extends string, P extends K>(set: readonly PlantKind<K>[], ...names: readonly P[]): PlantKind<P>[] {
  return names.map((name) => set.find((k) => k.name === name) as PlantKind<P>);
}

/** The three levels of one plant, or null when the file is missing or damaged. */
export async function loadPlant(assets: AssetManager, { name, model: file }: PlantKind): Promise<BufferGeometry[] | null> {
  const model = await assets.model(file);
  if (!model) return null;
  model.scene.updateMatrixWorld(true);
  const levels: BufferGeometry[] = [];
  for (let level = 0; level < 3; level++) {
    const mesh = model.scene.getObjectByName(`${name}_LOD${level}`) as Mesh | undefined;
    if (!mesh?.isMesh || !mesh.geometry.index) return null;
    levels.push(unpack(mesh.geometry, mesh.matrixWorld));
  }
  return levels;
}

/** Compressed files store positions as small integers with a scale in the node. The shader wants plain metres. */
function unpack(source: BufferGeometry, matrix: Matrix4): BufferGeometry {
  const from = source.getAttribute('position');
  const position = new Float32Array(from.count * 3);
  const v = new Vector3();
  for (let i = 0; i < from.count; i++) {
    v.fromBufferAttribute(from, i).applyMatrix4(matrix).toArray(position, i * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', source.getAttribute('normal'));
  geometry.setAttribute('uv', source.getAttribute('uv'));
  geometry.setAttribute('aShade', source.getAttribute('color'));
  geometry.setIndex(source.index);
  return geometry;
}

/**
 * Stand-ins for missing models: a stem with rounded clumps of foliage, or a tuft of blades.
 * They sample plain patches of the atlas, or a flat colour when that is missing as well.
 */
export function standIn(kind: PlantKind): BufferGeometry[] {
  return [0, 1, 2].map((level) => {
    const position: number[] = [];
    const normal: number[] = [];
    const shade: number[] = [];
    const index: number[] = [];
    const ball = (x: number, y: number, z: number, r: number, h: number): void => {
      const rows = level === 0 ? 6 : level === 1 ? 4 : 3;
      const cols = level === 0 ? 9 : level === 1 ? 7 : 5;
      const base = position.length / 3;
      for (let i = 0; i <= rows; i++) {
        const a = (i / rows) * Math.PI;
        for (let k = 0; k <= cols; k++) {
          const b = (k / cols) * Math.PI * 2;
          const wobble = 1 + 0.16 * Math.sin(b * 3 + x * 5 + i * 1.7) + 0.1 * Math.sin(b * 5 + z * 3);
          const nx = Math.sin(a) * Math.cos(b);
          const ny = Math.cos(a);
          const nz = Math.sin(a) * Math.sin(b);
          position.push(x + nx * r * wobble, y + ny * h * wobble, z + nz * r * wobble);
          normal.push(nx, ny, nz);
          const up = 0.5 + 0.5 * ny;
          shade.push(0.35 + 0.65 * up, 0.25, ((k * 7 + i * 3) % 9) / 10, up);
        }
      }
      for (let i = 0; i < rows; i++) {
        for (let k = 0; k < cols; k++) {
          const q = base + i * (cols + 1) + k;
          index.push(q, q + 1, q + cols + 2, q, q + cols + 2, q + cols + 1);
        }
      }
    };
    const h = kind.height;
    if (kind.habit === 'tree') {
      const sides = 6;
      const base = position.length / 3;
      for (const [y, r] of [[-1, 0.03], [h * 0.75, 0.012]]) {
        for (let k = 0; k <= sides; k++) {
          const b = (k / sides) * Math.PI * 2;
          position.push(Math.cos(b) * r * h, y, Math.sin(b) * r * h);
          normal.push(Math.cos(b), 0, Math.sin(b));
          shade.push(0.7, 0, 1, 0.5);
        }
      }
      for (let k = 0; k < sides; k++) index.push(base + k, base + k + sides + 1, base + k + sides + 2, base + k, base + k + sides + 2, base + k + 1);
      const clumps = level === 2 ? 3 : 6;
      for (let i = 0; i < clumps; i++) {
        const a = i * 2.4;
        const r = kind.room * (i ? 0.5 : 0.1);
        ball(Math.cos(a) * r, h * (0.86 - 0.05 * (i % 3) - (i ? 0.06 : 0)), Math.sin(a) * r, kind.room * 0.52, h * 0.11);
      }
    } else {
      const clumps = level === 2 ? 1 : 3;
      for (let i = 0; i < clumps; i++) {
        const a = i * 2.1;
        const r = clumps > 1 ? kind.room * 0.4 : 0;
        ball(Math.cos(a) * r, h * (0.45 - 0.08 * i), Math.sin(a) * r, kind.room * (clumps > 1 ? 0.6 : 0.95), h * 0.5);
      }
    }
    const count = position.length / 3;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(count * 2).fill(0.5), 2));
    geometry.setAttribute('aShade', new Uint8BufferAttribute(shade.map((s) => Math.round(Math.min(1, s) * 255)), 4, true));
    geometry.setIndex(index);
    return geometry;
  });
}
