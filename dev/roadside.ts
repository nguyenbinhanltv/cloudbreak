/**
 * What stands along the road of a track, before the place around it exists: the bare road, a plain slope as ground, the
 * landmarks of `src/tracks/<id>/landmarks.ts`, or as long as there is none the set that `layOutRoadside` derives.
 *   /dev/roadside.html?track=vinhhy      &derived=1 (never the track's own plan)  &quality=high  &weather=…
 *   &things=house_tile@200r5,motorbike_a@208r1.5/90       tries models beside the road: model@station, side, metres out / degrees turned
 * Console helpers (also for tools/shot.mjs --eval):
 *   view(s, d, {back, height, yaw, pitch, fov})     chase-camera pose on the road
 *   set                                             the furniture as data
 *   stats()                                         draw calls and triangles, of the whole picture and of the landmarks alone
 */
import * as THREE from 'three';
import { GRAPHICS } from '../src/config/GraphicsConfig';
import { TRACKS } from '../src/config/GameConfig';
import { AssetManager } from '../src/core/AssetManager';
import type { QualityLevel } from '../src/core/types';
import type { TrackWorld } from '../src/tracks/world';
import { installAtmosphere } from '../src/world/atmosphere';
import { Landmarks } from '../src/world/Landmarks';
import { roadsideOf } from '../src/world/landmarks/clear';
import { layOutRoadside } from '../src/world/landmarks/layout';
import { COUNTRY } from '../src/world/landmarks/surfaces';
import type { LandmarkPlan, RoadThing } from '../src/world/plans/landmarks';
import { RoadGenerator } from '../src/world/RoadGenerator';
import { RoadPath } from '../src/world/RoadPath';
import type { TerrainQuery, WorldContext, WorldView } from '../src/world/types';
import { WeatherSystem } from '../src/world/WeatherSystem';

const query = new URLSearchParams(location.search);
const track = TRACKS.find((t) => t.id === (query.get('track') ?? 'vinhhy'))!;
const path = new RoadPath(track);
const quality = GRAPHICS[(query.get('quality') as QualityLevel) ?? 'high'];
const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.setSize(innerWidth, innerHeight, false);
renderer.info.autoReset = false;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(56, innerWidth / innerHeight, 0.25, 30000);
const assets = new AssetManager('/');
assets.setLimits(quality);

const plans = import.meta.glob<Record<string, LandmarkPlan>>('../src/tracks/*/landmarks.ts');
const own = query.get('derived') ? undefined : plans[`../src/tracks/${track.id}/landmarks.ts`];

/** Kilometre stones as far as the print sheet of the place has numbers for them. */
async function derived(): Promise<LandmarkPlan> {
  const { cells } = (await (await fetch(`/textures/${track.id}/prints.json`)).json()) as { cells: Record<string, unknown> };
  const km = Object.keys(cells).filter((k) => /^km\d+$/.test(k)).map((k) => Number(k.slice(2)));
  const coast = track.id === 'vinhhy';
  return {
    models: ['furniture', 'gantry', 'signs', 'poles'],
    surfaces: [COUNTRY],
    prints: track.id,
    roadside: layOutRoadside(path, {
      stones: { s: 400, km: Math.min(...km), count: 1 },
      line: coast ? { models: ['pole_coast_a', 'pole_coast_b'], end: 'pole_coast_lamp', every: ['pole_coast_lamp', 6] } : { models: ['pole_wood_a', 'pole_wood_b'], end: 'pole_wood_c', every: ['pole_wood_c', 7] },
    }),
  };
}
let plan = own ? Object.values(await own())[0] : await derived();
const tried = (query.get('things') ?? '').split(',').flatMap((text): RoadThing[] => {
  const m = /^(\w+)@(\d+)([lr])([\d.]+)(?:\/(-?\d+))?$/.exec(text);
  return m ? [{ model: m[1], s: Number(m[2]), side: m[3] === 'l' ? 'left' : 'right', out: Number(m[4]), turn: (Number(m[5] ?? 0) * Math.PI) / 180, ...(m[1].startsWith('house_') && { pad: [4, 3, 3] as const }) }] : [];
});
if (tried.length) {
  const set = roadsideOf(plan, path)!;
  plan = { ...plan, models: [...new Set([...plan.models, 'signs', 'poles', 'farm', 'street', 'houses'])], surfaces: plan.surfaces ?? [COUNTRY], roadside: { ...set, things: [...set.things, ...tried] } };
}
const world = { road: {}, weather: {}, sound: {}, rocks: { look: { surface: 'granite' } }, landmarks: plan } as unknown as TrackWorld;

const terrain: TerrainQuery = {
  heightAt(x, z) {
    const n = path.nearest(x, z, 160);
    if (!n) return 0;
    const side = n.d < 0 ? 'left' : 'right';
    const out = Math.abs(n.d) - path.lookup(side === 'left' ? path.halfLeft : path.halfRight, n.s) - track.shoulder;
    const wall = path.wallHeight(n.s, side);
    const { y } = path.sampleAt(n.s);
    if (out < 0) return y - 0.6;
    return wall > 0.5 ? y + wall + out * 0.5 : y - 0.25 - out * 0.35;
  },
  normalAt: (_x, _z, out) => out.set(0, 1, 0),
  masksAt: (_x, _z, out) => Object.assign(out, { forest: 1, rock: 0, sand: 0, flow: 0 }),
};
installAtmosphere();
const weather = new WeatherSystem(renderer, scene, quality, world.weather);
await weather.load(query.get('weather') ?? track.weather);

/** The ground beside the road as two ribbons. */
function ground(): THREE.Mesh {
  const at = [-1.4, 1.2, 3, 7, 14, 28, 45];
  const position: number[] = [];
  const index: number[] = [];
  const p = { x: 0, y: 0, z: 0 };
  for (const sign of [-1, 1]) {
    for (let s = path.sMin; s <= path.sMax; s += 4) {
      const side = sign < 0 ? 'left' : 'right';
      const edge = path.lookup(sign < 0 ? path.halfLeft : path.halfRight, s) + track.shoulder;
      const wall = path.wallHeight(s, side);
      for (const [i, out] of at.entries()) {
        const o = out + (wall > 0.5 ? wall * (path.barrierAt(s, side) === 'rockcut' ? 0.16 : 0.1) : 0);
        path.toWorld(s, sign * (edge + o), p);
        const y = path.sampleAt(s).y;
        const v = position.push(p.x, wall > 0.5 ? y + wall + o * 0.5 : y - 0.25 - o * 0.35, p.z) / 3 - 1;
        if (s === path.sMin || !i) continue;
        const quad = [v - 1, v, v - at.length - 1, v - at.length];
        index.push(...(sign > 0 ? [quad[0], quad[1], quad[2], quad[2], quad[1], quad[3]] : [quad[0], quad[2], quad[1], quad[1], quad[2], quad[3]]));
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x5f6b3c, roughness: 1, side: THREE.DoubleSide }));
  mesh.receiveShadow = true;
  return mesh;
}
scene.add(ground());
const ctx: WorldContext = { scene, renderer, path, world, quality, assets, terrain, sunDirection: weather.sunDirection.clone() };
const landmarks = new Landmarks();
const systems = [new RoadGenerator(() => null), landmarks];
for (const system of systems) await system.load(ctx);

const player = new THREE.Vector3();
const state: WorldView = { camera, playerPosition: player, playerS: 0, playerSpeed: 0, time: 0, pixels: innerHeight };
function draw(): void {
  state.time += 1 / 60;
  weather.update(1 / 60, camera, player, 0);
  for (const system of systems) system.update(1 / 60, state);
  renderer.info.reset();
  renderer.render(scene, camera);
}
function stats(): string {
  const all = { ...renderer.info.render };
  landmarks.root.visible = false;
  draw();
  const rest = { ...renderer.info.render };
  landmarks.root.visible = true;
  draw();
  return `calls ${all.calls} (landmarks ${all.calls - rest.calls}) tris ${all.triangles} (landmarks with shadows ${all.triangles - rest.triangles})`;
}
function view(s: number, d = 0, o: { yaw?: number; pitch?: number; height?: number; back?: number; fov?: number } = {}): string {
  path.toWorld(s, d, player);
  state.playerS = s;
  const q = path.sampleAt(s);
  const back = o.back ?? 5.8;
  camera.fov = o.fov ?? 56;
  camera.updateProjectionMatrix();
  camera.position.set(player.x + Math.sin(q.heading) * back, player.y + (o.height ?? 2.3) - q.grade * back, player.z + Math.cos(q.heading) * back);
  camera.rotation.set(((o.pitch ?? -5) * Math.PI) / 180 + Math.atan(q.grade), q.heading + ((o.yaw ?? 0) * Math.PI) / 180, 0, 'YXZ');
  camera.updateMatrixWorld();
  for (let i = 0; i < 3; i++) draw();
  return `${s}: ${stats()}`;
}
Object.assign(window, { view, stats, set: roadsideOf(plan, path), path, scene, camera, renderer, landmarks, THREE });
view(40);
Object.assign(window, { ready: true });
