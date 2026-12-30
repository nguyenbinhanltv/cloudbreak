/**
 * The plants of Khau Phạ under the game's own light and post processing.
 *   /dev/terraces.html                 a staircase of invented fields: rice, stubble, sheaves, the skin of the far fields
 *   /dev/terraces.html?land=1          the baked land with its terraces and the real composition (src/tracks/khaupha/flora.ts, cropPlan.ts)
 *   &with=landmarks,rocks,streams      more of the world, slower
 *   &quality=high|medium|low|ultra     &post=0      &flora=0      &crops=0
 * Console helpers (also for tools/shot.mjs --eval):
 *   eye([x, y, z], azimuth, pitch, fov)             free camera; azimuth clockwise from north; y null: 1.6 m above the ground
 *   view(s, d, {back, height, yaw, pitch, fov})     chase-camera pose on the road (with land=1)
 *   wave(seconds)                                   lets the wind run on
 *   freeze(level)                                   shows every patch in one level of detail (0..3), null: as in the game
 */
import * as THREE from 'three';
import { GRAPHICS } from '../src/config/GraphicsConfig';
import { AssetManager } from '../src/core/AssetManager';
import type { QualityLevel } from '../src/core/types';
import { PostProcessing } from '../src/effects/PostProcessing';
import { KhauPha } from '../src/tracks/KhauPha';
import type { TrackWorld } from '../src/tracks/world';
import { Crops } from '../src/tracks/khaupha/crops';
import { weather as weatherPlan } from '../src/tracks/khaupha/weather';
import { installAtmosphere } from '../src/world/atmosphere';
import { RoadPath } from '../src/world/RoadPath';
import type { TerrainQuery, WorldContext, WorldSystem, WorldView } from '../src/world/types';
import { WeatherSystem } from '../src/world/WeatherSystem';

const query = new URLSearchParams(location.search);
const path = new RoadPath(KhauPha);
const quality = GRAPHICS[(query.get('quality') as QualityLevel) ?? 'high'];
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c') as HTMLCanvasElement, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.setSize(innerWidth, innerHeight, false);
renderer.info.autoReset = false;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(56, innerWidth / innerHeight, 0.25, 30000);
const assets = new AssetManager('/');
assets.setLimits(quality);
installAtmosphere();
const weather = new WeatherSystem(renderer, scene, quality, weatherPlan);
await weather.load(query.get('weather') ?? KhauPha.weather);

interface Bench { world: TrackWorld; terrain: TerrainQuery; systems(ctx: WorldContext): Promise<WorldSystem[]>; crops: Crops; first(): unknown }
const has = (name: string): boolean => (query.get('with') ?? '').split(',').includes(name);

/** The real place. Nothing but plants on the land and the road, unless more is asked for. */
async function land(): Promise<Bench> {
  const [{ default: real }, { flora }, { createCrops }, { Terraces, terraceGround, terraceShader }, { TerrainGenerator }, { RoadGenerator }, { VegetationSystem }] = await Promise.all([
    import('../src/tracks/khaupha/world'), import('../src/tracks/khaupha/flora'), import('../src/tracks/khaupha/cropPlan'), import('../src/tracks/khaupha/terraces'),
    import('../src/world/TerrainGenerator'), import('../src/world/RoadGenerator'), import('../src/world/VegetationSystem'),
  ]);
  // The land brings its terraces itself once its own plan names them.
  const terraced = real.terrain!.overlay ? real.terrain! : { ...real.terrain!, overlay: terraceGround, shader: terraceShader(real.terrain!.shader) };
  const whole: TrackWorld = { ...real, flora, terrain: terraced };
  const ground = new TerrainGenerator();
  await ground.prepare({ assets, path, quality, world: whole });
  await (weather as { settle?(terrain: unknown, path: RoadPath): Promise<void> }).settle?.(ground, path);
  const planted = createCrops();
  return {
    world: whole, terrain: ground, crops: planted, first: () => view(1500),
    async systems() {
      const list: WorldSystem[] = [ground, new RoadGenerator(() => ground.groundMaterial)];
      if (has('streams')) list.push(new (await import('../src/world/Streams')).Streams());
      if (query.get('flora') !== '0') list.push(new VegetationSystem());
      if (has('rocks')) list.push(new (await import('../src/world/RockSystem')).RockSystem());
      if (has('landmarks')) list.push(new (await import('../src/world/Landmarks')).Landmarks());
      return [...list, new Terraces()];
    },
  };
}
/** Fields without a road, a hill or a skin. */
async function bench(): Promise<Bench> {
  const steps = await import('../tests/flora/riceSteps');
  return {
    world: { weather: weatherPlan, sound: {} } as unknown as TrackWorld, terrain: steps.createTerrain(path), crops: new Crops({ fields: steps.fields(), bunds: steps.bunds() }),
    systems: (ctx) => steps.systems(ctx), first: () => eye([0, 1.4, 12], 300, 2),
  };
}
const place = await (query.get('land') ? land() : bench());
const { terrain, world } = place;
const crops = query.get('crops') === '0' ? null : place.crops;
const ctx: WorldContext = { scene, renderer, path, world, quality, assets, terrain, sunDirection: weather.sunDirection.clone() };
const systems: WorldSystem[] = [...(await place.systems(ctx)), ...(crops ? [crops] : [])];
for (const system of systems) {
  const t0 = performance.now();
  await system.load(ctx);
  console.log(`[shot] ${system.constructor.name} loaded in ${(performance.now() - t0).toFixed(0)} ms`);
}
const post = query.get('post') === '0' ? null : new PostProcessing(renderer, quality);
post?.setSize(innerWidth, innerHeight);
post?.setGrade(weather.preset);

const player = new THREE.Vector3();
const state: WorldView = { camera, playerPosition: player, playerS: 0, playerSpeed: 0, time: 0, pixels: innerHeight };
function draw(dt = 1 / 60): void {
  state.time += dt;
  weather.update(dt, camera, player, 0, state.playerS);
  for (const system of systems) system.update(dt, state);
  renderer.info.reset();
  if (post) post.render(scene, camera, dt, { speed: 0, boost: 0, focus: new THREE.Vector2(0.5, 0.5), reducedMotion: false });
  else renderer.render(scene, camera);
}
function settle(): string {
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  for (let i = 0; i < 6; i++) draw();
  const flora = systems.find((s) => 'counts' in s && s !== crops) as { counts: { triangles: number; calls: number } } | undefined;
  return `${JSON.stringify(crops?.counts)} flora ${JSON.stringify(flora?.counts)} all ${renderer.info.render.triangles} tris ${renderer.info.render.calls} calls`;
}
function eye([x, y, z]: [number, number | null, number], azimuth: number, pitch: number, fov = 56): string {
  camera.position.set(x, y ?? terrain.heightAt(x, z) + 1.6, z);
  player.copy(camera.position);
  const n = path.nearest(x, z, 4000);
  if (n) state.playerS = n.s;
  camera.fov = fov;
  camera.rotation.set((pitch * Math.PI) / 180, (-azimuth * Math.PI) / 180, 0, 'YXZ');
  return settle();
}
function view(s: number, d = 0, o: { yaw?: number; pitch?: number; height?: number; back?: number; fov?: number } = {}): string {
  path.toWorld(s, d, player);
  state.playerS = s;
  const q = path.sampleAt(s);
  const back = o.back ?? 5.8;
  camera.fov = o.fov ?? 60;
  camera.position.set(player.x + Math.sin(q.heading) * back, player.y + (o.height ?? 2.3) - q.grade * back, player.z + Math.cos(q.heading) * back);
  camera.rotation.set(((o.pitch ?? -4) * Math.PI) / 180 + Math.atan(q.grade), q.heading + ((o.yaw ?? 0) * Math.PI) / 180, 0, 'YXZ');
  return `${s}: ${settle()}`;
}
function wave(seconds: number): string {
  for (let t = 0; t < seconds; t += 1 / 30) for (const s of systems) s.update(1 / 30, state);
  return settle();
}
Object.assign(window, { eye, view, wave, freeze: (level: number | null) => { if (crops) crops.only = level; return settle(); }, draw, path, scene, camera, renderer, terrain, weather, systems, crops, THREE });
place.first();
Object.assign(window, { ready: true });
