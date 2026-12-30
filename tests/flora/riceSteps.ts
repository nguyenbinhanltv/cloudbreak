import { BufferAttribute, BufferGeometry, Color, Mesh, MeshStandardMaterial } from 'three';
import type { Crop, CropField, Ground2 } from '../../src/tracks/khaupha/cropFields';
import type { BundLine } from '../../src/tracks/khaupha/crops';
import type { TerrainQuery, WorldContext, WorldSystem } from '../../src/world/types';

/**
 * A staircase of fields without a road, for judging the crops of Khau Phạ in /dev/terraces.html: terraces climb to the
 * north, their edges wind along the slope, cross bunds divide them, and every crop has its place.
 */

const STEP = 1.2;
const DEPTH = 5.4;
const LEVELS = 26;
const LONG = 170;
const BUND = 0.34;

/** North edge of terrace k at a place along the slope (its south edge is that of k - 1). */
const edge = (k: number, x: number): number => -k * DEPTH - 3.4 * Math.sin(x * 0.045 + k * 0.05) - 1.5 * Math.sin(x * 0.11 + k * 0.32) - 0.35 * Math.sin(x * 0.4 + k * 1.3);
const levelAt = (x: number, z: number): number => {
  for (let k = 0; k <= LEVELS; k++) if (z > edge(k, x)) return k;
  return LEVELS + 1;
};
const cross = (k: number): number[] => [-LONG, -118 + ((k * 37) % 23), -62 + ((k * 53) % 31), -8 + ((k * 29) % 25), 48 + ((k * 41) % 27), 104 + ((k * 31) % 19), LONG];

const CROPS: readonly Crop[] = ['gold', 'gold', 'green', 'gold', 'cut', 'gold', 'half', 'gold', 'gold', 'cut', 'gold', 'half', 'gold'];
const cropOf = (k: number, piece: number): Crop => (k < 2 ? 'gold' : CROPS[(k * 5 + piece * 3) % CROPS.length]);

export function createTerrain(_path: unknown): TerrainQuery {
  const heightAt = (x: number, z: number): number => levelAt(x, z) * STEP;
  return {
    heightAt,
    normalAt: (_x, _z, out) => out.set(0, 1, 0),
    masksAt: (_x, _z, out) => Object.assign(out, { forest: 0, rock: 0, sand: 0, flow: 0 }),
  };
}

export function fields(): CropField[] {
  const out: CropField[] = [];
  for (let k = 0; k <= LEVELS; k++) {
    const walls = cross(k);
    for (let piece = 0; piece + 1 < walls.length; piece++) {
      const [a, b] = [walls[piece] + BUND / 2, walls[piece + 1] - BUND / 2];
      const south: Ground2[] = [];
      const north: Ground2[] = [];
      const n = Math.ceil((b - a) / 1.5);
      for (let i = 0; i <= n; i++) {
        const x = a + ((b - a) * i) / n;
        south.push([x, (k ? edge(k - 1, x) : 14) - BUND - 0.05]);
        north.push([x, edge(k, x) + 0.42]);
      }
      out.push({ crop: cropOf(k, piece), outline: [...south, ...north.reverse()], rows: south, y: k * STEP, seed: k * 100 + piece, ...(cropOf(k, piece) === 'cut' ? { sheaves: (k + piece) % 2 === 0 } : {}) });
    }
  }
  return out;
}

/** Soil, green bunds and faces. */
export function steps(): Mesh {
  const position: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  const [soil, bund, face, foot] = ['#6b5236', '#5f7a30', '#53692c', '#4a4426'].map((c) => new Color(c));
  const n = 2 * LONG;
  for (let k = 0; k <= LEVELS; k++) {
    const rows: [(x: number) => number, number, Color][] = [
      [(x) => (k ? edge(k - 1, x) : 14) + 0.36, k * STEP - STEP, foot], [(x) => (k ? edge(k - 1, x) : 14) + 0.02, k * STEP + 0.12, face], [(x) => (k ? edge(k - 1, x) : 14) - 0.05, k * STEP + 0.2, bund],
      [(x) => (k ? edge(k - 1, x) : 14) - 0.27, k * STEP + 0.18, bund], [(x) => (k ? edge(k - 1, x) : 14) - 0.38, k * STEP, soil], [(x) => edge(k, x) + 0.3, k * STEP, soil],
    ];
    for (const [z, y, c] of rows) {
      const base = position.length / 3;
      for (let i = 0; i <= n; i++) {
        position.push(-LONG + i, y, z(-LONG + i));
        colour.push(c.r, c.g, c.b);
        if (i && base && index !== null && y !== k * STEP - STEP) {
          const [a, b] = [base + i - 1, base - n - 1 + i - 1];
          index.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(colour), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const mesh = new Mesh(g, new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: 2 }));
  mesh.name = 'steps';
  mesh.receiveShadow = mesh.castShadow = true;
  return mesh;
}

/** The crowns of the bunds on the valley side, for their grass. */
export function bunds(): BundLine[] {
  const out: BundLine[] = [];
  for (let k = 0; k <= LEVELS; k++) {
    const line: Ground2[] = [];
    for (let x = -LONG; x <= LONG; x += 1.5) line.push([x, (k ? edge(k - 1, x) : 14) - 0.16]);
    out.push({ line, y: k * STEP + 0.17 });
  }
  return out;
}

export async function systems({ scene }: WorldContext): Promise<WorldSystem[]> {
  scene.add(steps());
  return [];
}
