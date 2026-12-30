/**
 * The plants of Ô Quy Hồ under the air of the track, on the real road and a rough land between the ridges of the document
 * (tests/flora/cloudForest.ts). For the time before the land is baked, and to compare; afterwards use /dev/world.html?track=oquyho.
 *   ?quality=high|medium|low   &weather=golden-hour   &road=0 (no road)
 * Console helpers (also for tools/shot.mjs --eval):
 *   view(s, d, { yaw, pitch, height, back, fov })      camera of the driver
 *   fly([x, y, z], [tx, ty, tz], fov)                  free camera
 *   canopy([x0, x1, z0, z1], lift)                     canopy_cloudforest laid over a piece of the land
 */
import * as THREE from 'three';
import { GRAPHICS } from '../src/config/GraphicsConfig';
import { AssetManager } from '../src/core/AssetManager';
import type { QualityLevel } from '../src/core/types';
import { road } from '../src/tracks/oquyho/road';
import { weather as air } from '../src/tracks/oquyho/weather';
import type { TrackWorld } from '../src/tracks/world';
import { installAtmosphere } from '../src/world/atmosphere';
import { RoadGenerator } from '../src/world/RoadGenerator';
import { RoadPath } from '../src/world/RoadPath';
import type { WorldContext, WorldView } from '../src/world/types';
import { VegetationSystem } from '../src/world/VegetationSystem';
import { WeatherSystem } from '../src/world/WeatherSystem';
import { createGround, createTerrain, flora, track } from '../tests/flora/cloudForest';

const query = new URLSearchParams(location.search);
const quality = GRAPHICS[(query.get('quality') as QualityLevel) ?? 'high'];
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c') as HTMLCanvasElement, antialias: true });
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
const weather = new WeatherSystem(renderer, scene, quality, air);
await weather.load(query.get('weather') ?? track.weather);

const path = new RoadPath(track);
const terrain = createTerrain(path);
const world = { road, weather: air, sound: {}, water: null, rocks: { look: { surface: 'schist' } }, flora } as unknown as TrackWorld;
const ctx: WorldContext = { scene, renderer, path, world, quality, assets, terrain, sunDirection: weather.sunDirection.clone() };
scene.add(createGround(path, terrain));
const plants = new VegetationSystem();
const systems = [...(query.get('road') === '0' ? [] : [new RoadGenerator(() => null)]), plants];
for (const system of systems) {
  const t = performance.now();
  await system.load(ctx);
  console.log(`[shot] ${system.constructor.name} in ${(performance.now() - t).toFixed(0)} ms`);
}
console.log(`[shot] ${plants.counts.plants} plants`);

const player = new THREE.Vector3();
const state: WorldView = { camera, playerPosition: player, playerS: 0, playerSpeed: 0, time: 0, pixels: innerHeight };
function draw(times = 3): string {
  for (let i = 0; i < times; i++) {
    state.time += 1 / 60;
    weather.update(1 / 60, camera, player, path.lookup(path.mist, state.playerS), state.playerS);
    state.lamps = weather.lampLight;
    for (const x of systems) x.update(1 / 60, state);
    renderer.info.reset();
    renderer.render(scene, camera);
  }
  return `${JSON.stringify({ ...plants.counts, triangles: plants.counts.triangles })} all: ${renderer.info.render.calls} calls ${renderer.info.render.triangles} tris`;
}
function view(s: number, d = 0, o: { yaw?: number; pitch?: number; height?: number; back?: number; fov?: number } = {}): string {
  path.toWorld(s, d, player);
  state.playerS = s;
  const q = path.sampleAt(s);
  const back = o.back ?? 5.8;
  camera.fov = o.fov ?? 56;
  camera.updateProjectionMatrix();
  camera.position.set(player.x + Math.sin(q.heading) * back, player.y + (o.height ?? 2.3) - q.grade * back, player.z + Math.cos(q.heading) * back);
  camera.rotation.set(((o.pitch ?? -2) * Math.PI) / 180 + Math.atan(q.grade), q.heading + ((o.yaw ?? 0) * Math.PI) / 180, 0, 'YXZ');
  camera.updateMatrixWorld();
  return draw(16);
}
function fly(eye: [number, number, number], target: [number, number, number], fov = 50): string {
  const n = path.nearest(eye[0], eye[2], 4000);
  if (n) path.toWorld((state.playerS = n.s), 0, player);
  camera.fov = fov;
  camera.updateProjectionMatrix();
  camera.position.set(...eye);
  camera.lookAt(...target);
  camera.updateMatrixWorld();
  return draw(16);
}
async function canopy([x0, x1, z0, z1]: [number, number, number, number], lift = 14): Promise<string> {
  const picture = (name: string, srgb: boolean): Promise<THREE.Texture> => assets.texture(`textures/surfaces/canopy_cloudforest_${name}.webp`, { srgb });
  const [map, normalMap, aoMap] = [await picture('albedo', true), await picture('normal', false), await picture('orm', false)];
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0, 160, 160).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map, normalMap, aoMap, roughness: 0.9 }));
  const { position, uv } = mesh.geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const [x, z] = [position.getX(i) + (x0 + x1) / 2, position.getZ(i) + (z0 + z1) / 2];
    position.setXYZ(i, x, terrain.heightAt(x, z) + lift, z);
    uv.setXY(i, x / 64, -z / 64);
  }
  mesh.geometry.computeVertexNormals();
  scene.add(mesh);
  return draw();
}
Object.assign(window, { view, fly, canopy, draw, path, terrain, plants, weather, scene, camera, renderer, THREE });
view(380);
Object.assign(window, { ready: true });
