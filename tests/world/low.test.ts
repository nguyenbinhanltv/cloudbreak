import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicMaterial, OrthographicCamera, PlaneGeometry, Scene, type Camera, type Object3D,
} from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { GRAPHICS } from '../../src/config/GraphicsConfig';
import { VEHICLES } from '../../src/config/VehicleConfig';
import type { AssetManager } from '../../src/core/AssetManager';
import haivan from '../../src/tracks/haivan/world';
import khaupha from '../../src/tracks/khaupha/world';
import mapileng from '../../src/tracks/mapileng/world';
import ngoanmuc from '../../src/tracks/ngoanmuc/world';
import oquyho from '../../src/tracks/oquyho/world';
import vinhhy from '../../src/tracks/vinhhy/world';
import { SWITCH_LOW } from '../../src/vehicle/VehicleModel';
import { cutParts, StaticBatches } from '../../src/world/StaticBatches';
import { DETAIL, landSurface } from '../../src/world/TerrainGenerator';
import { loadLand } from '../../src/world/shaders/terrainData';

/**
 * The budget of Low is 300,000 triangles and 150 draw calls with four cars. Only a running game can count a frame
 * (tools/frame-cost.mjs); these tests hold what the count is made of.
 */

const PUBLIC = join(import.meta.dirname, '../../public');

describe('the Low preset', () => {
  it('draws straight to the screen, without the passes and maps a phone cannot afford', () => {
    const { low } = GRAPHICS;
    expect(low.post).toBe(false);
    expect(low.msaa).toBe(0);
    expect(low.maxPixelRatio).toBeLessThanOrEqual(1);
    expect(low.shadowMapSize).toBeLessThanOrEqual(1024);
    expect(low.textureSize).toBeLessThanOrEqual(512);
    expect(low.compressedTextures).toBe(true);
    expect(low.water).toBe(0);
  });
});

describe('the cars on Low', () => {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const triangles = async (path: string, level: number): Promise<number> => {
    const data = readFileSync(join(PUBLIC, path.replace('.glb', `_lod${level}.glb`)));
    const { scene } = await loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '');
    let sum = 0;
    scene.traverse((o) => {
      const { geometry } = o as Mesh;
      if (geometry) sum += (geometry.index ?? geometry.attributes.position).count / 3;
    });
    return sum;
  };

  it('cost at most a fifth of the frame: one better model, three simple ones, four simple shadows', async () => {
    // The next car on the grid stands 7.5 m further on and two lanes to the side; the camera is some 6 m behind the player.
    expect(SWITCH_LOW[0]).toBeLessThan(12.5);
    for (const { id, modelPath } of VEHICLES) {
      const [better, simple] = [await triangles(modelPath, 1), await triangles(modelPath, 2)];
      expect(better + 3 * simple + 4 * simple, `${id}: ${better} and ${simple}`).toBeLessThan(60_000);
    }
  }, 60_000);
});

describe('the land on Low', () => {
  // The largest is Hải Vân with 129,000, of which up to 80,000 are in the picture.
  const most = 140_000;
  const files = {
    json: async (p: string) => (existsSync(join(PUBLIC, p)) ? JSON.parse(readFileSync(join(PUBLIC, p), 'utf8')) : null),
    binary: async (p: string) => (existsSync(join(PUBLIC, p)) ? new Uint8Array(readFileSync(join(PUBLIC, p))).buffer : null),
  } as unknown as AssetManager;
  const worlds = { haivan, mapileng, khaupha, oquyho, vinhhy, ngoanmuc };

  for (const [id, world] of Object.entries(worlds)) {
    it(`${id} is much simpler than on High and small as a whole`, async () => {
      const land = (await loadLand(files, `environments/${id}/`))!;
      expect(land).not.toBeNull();
      const count = (level: 'low' | 'high'): number =>
        landSurface(land, DETAIL[level].error * (world.terrain.coarser ?? 1), world.terrain.deepest).index.length / 3;
      const [low, high] = [count('low'), count('high')];
      expect(low).toBeLessThan(most);
      expect(low).toBeLessThan(high * 0.6);
    }, 60_000);
  }
});

// ------------------------------------------------------------------------------------------------ packed meshes

/** Stands in for the graphics card: counts what the packs ask for. */
function card(multiDraw = true) {
  const drawn: number[] = [];
  const gl = { TRIANGLES: 4, UNSIGNED_INT: 5125, drawElements: (_m: number, count: number) => void drawn.push(count) };
  const many = { multiDrawElementsWEBGL: (_m: number, counts: Int32Array, _o: number, _t: number, _s: Int32Array, _p: number, n: number) => void drawn.push(...counts.subarray(0, n)) };
  const info = { render: { calls: 0, triangles: 0 } };
  return { drawn, info, getContext: () => gl, extensions: { get: () => (multiDraw ? many : null) } };
}

type Hooks = Record<'onBeforeRender' | 'onAfterRender' | 'onBeforeShadow' | 'onAfterShadow', (...a: unknown[]) => void>;
const packsOf = (root: Object3D): (Mesh & Hooks)[] => root.children.filter((o) => o.name.startsWith('packed')) as unknown as (Mesh & Hooks)[];

/** One frame: triangles in the picture and in the shadow map, and the draw calls three.js counts for them. */
function frame(root: Object3D, camera: Camera, renderer = card()) {
  let calls = 0;
  const pass = (before: () => void, after: () => void, pack: Mesh): number => {
    const { triangles } = renderer.info.render;
    before();
    if (pack.geometry.drawRange.count >= 0) calls++;
    after();
    return renderer.info.render.triangles - triangles;
  };
  let seen = 0;
  let shadow = 0;
  for (const pack of packsOf(root)) {
    if (!pack.visible) continue;
    seen += pass(() => pack.onBeforeRender(renderer, null, camera), () => pack.onAfterRender(renderer), pack);
    if (pack.castShadow) shadow += pass(() => pack.onBeforeShadow(renderer, null, camera, camera), () => pack.onAfterShadow(renderer), pack);
  }
  return { seen, shadow, calls: calls + renderer.info.render.calls };
}

/** Looks down on a square of `half` metres to each side of the origin. */
function above(half: number): Camera {
  const camera = new OrthographicCamera(-half, half, half, -half, 1, 500);
  camera.position.set(0, 200, 0);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  return camera;
}

function village() {
  const scene = new Scene();
  const root = new Group();
  root.userData.still = true;
  scene.add(root);
  const [stone, steel] = [new MeshBasicMaterial({ name: 'stone' }), new MeshBasicMaterial({ name: 'steel' })];
  const glass = new MeshBasicMaterial({ name: 'glass', transparent: true });
  const box = (material: MeshBasicMaterial, x: number, parent: Object3D): Mesh => {
    const mesh = new Mesh(new BoxGeometry(2, 2, 2), material);
    mesh.position.x = x;
    parent.add(mesh);
    return mesh;
  };
  const [near, far] = [new Group(), new Group()];
  root.add(near, far);
  const meshes = { stone: box(stone, 0, near), steel: box(steel, 4, near), stone2: box(stone, 100, far), glass: box(glass, 2, near) };
  meshes.stone.castShadow = true;
  const packed = new StaticBatches(scene);
  packed.update();
  return { scene, root, near, far, packed, ...meshes };
}

describe('StaticBatches', () => {
  it('draws everything of one material with one call and leaves out nothing', () => {
    const { root, near, glass } = village();
    const all = frame(root, above(400));
    expect(all.seen).toBe(36);
    expect(all.shadow).toBe(12);
    // Stone, steel, and the shadow of the stone. Its caster draws nothing into the picture.
    expect(all.calls).toBe(3);
    expect(near.children).toEqual([glass]);
  });

  it('leaves out what is not in the picture, or hidden by its system', () => {
    const { root, far, stone, steel, packed } = village();
    expect(frame(root, above(20)).seen).toBe(24);
    far.visible = false;
    packed.update();
    expect(frame(root, above(400)).seen).toBe(24);
    far.visible = true;
    // The line of sight hides through layers.
    far.layers.mask = 0;
    steel.visible = false;
    packed.update();
    expect(frame(root, above(400)).seen).toBe(12);
    stone.visible = false;
    packed.update();
    expect(frame(root, above(400))).toEqual({ seen: 0, shadow: 0, calls: 0 });
  });

  it('follows draw range, shadow range and material of a mesh', () => {
    const { root, stone, stone2, packed } = village();
    stone.geometry.setDrawRange(0, 6);
    stone.userData.casts = { start: 6, count: 3 };
    stone2.material = new MeshBasicMaterial({ name: 'moss' });
    packed.update();
    const now = frame(root, above(400));
    expect(now.seen).toBe(2 + 12 + 12);
    expect(now.shadow).toBe(1);
    expect(packsOf(root).filter((p) => p.visible).map((p) => p.name).sort()).toEqual(['packed moss', 'packed shadow', 'packed steel', 'packed stone']);
  });

  it('draws the same without multi-draw, and counts its calls honestly', () => {
    const { root } = village();
    const plain = card(false);
    const all = frame(root, above(400), plain);
    expect(all.seen).toBe(36);
    expect(plain.drawn.reduce((a, b) => a + b)).toBe((36 + 12) * 3);
    expect(all.calls).toBe(3 + plain.drawn.length);
  });

  it('puts what was turned and moved where it stood', () => {
    const { root } = village();
    const [pack] = packsOf(root);
    const { array } = pack.geometry.attributes.position;
    const xs = Array.from({ length: array.length / 3 }, (_, i) => array[i * 3]);
    expect(Math.max(...xs)).toBeCloseTo(101);
    expect(Math.min(...xs)).toBeCloseTo(-1);
  });

  it('hands the bounds of what it took to the line of sight', () => {
    const { root, near, far } = village();
    const sights = root.userData.sights as [Object3D, { min: { x: number }; max: { x: number } }][];
    expect(sights.map(([what]) => what)).toEqual([near, far]);
    expect(sights[0][1].max.x).toBeCloseTo(5);
    expect(sights[1][1].min.x).toBeCloseTo(99);
  });
});

describe('cutParts', () => {
  it('keeps every triangle once, in parts that are small enough and lie inside their ball', () => {
    const plane = new PlaneGeometry(600, 40, 120, 8);
    const g = new BufferGeometry().setAttribute('position', plane.attributes.position as BufferAttribute).setIndex(plane.index);
    const index = g.index!.array;
    const position = g.attributes.position.array;
    const parts = cutParts(index, 0, index.length, position, { triangles: 100, width: 80 });
    expect(parts.length).toBeGreaterThan(8);
    let end = 0;
    for (const { start, count, x, y, z, r } of parts) {
      expect(start).toBe(end);
      end = start + count;
      expect(count).toBeLessThanOrEqual(300);
      for (let k = start; k < end; k++) {
        const v = index[k] * 3;
        expect(Math.hypot(position[v] - x, position[v + 1] - y, position[v + 2] - z)).toBeLessThanOrEqual(r);
      }
    }
    expect(end).toBe(index.length);
  });
});
