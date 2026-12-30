/**
 * The world of one track with whatever systems exist so far, without the game.
 *   ?track=haivan (any id from GameConfig)
 *   /dev/world.html?only=terrain,rocks      load only some of: terrain water streams flora rocks landmarks extras (road, sky always)
 *   &quality=high  &weather=golden-sunrise (default: the track's own)  &post=1
 *   &ktx2=0   WebP on Low and Medium instead of the compressed copies
 * A track without a world yet shows its bare road.
 * Console helpers (also for tools/shot.mjs --eval):
 *   view(s, d, {back, height, yaw, pitch, fov, car})   chase-camera pose on the road
 *   fly([x,y,z], [tx,ty,tz], fov)                      free camera
 *   play(seconds, s)                                   run update() for a while with the player at station s (train, waves)
 *   stats()                                            draw calls and triangles of the last frame
 */
import * as THREE from 'three';
import { AssetManager } from '../src/core/AssetManager';
import { textureLimits } from '../src/core/ktx2/limits';
import { GRAPHICS } from '../src/config/GraphicsConfig';
import type { QualityLevel } from '../src/core/types';
import { TRACKS } from '../src/config/GameConfig';
import { hasWorld } from '../src/tracks/worlds';
import { RoadGenerator } from '../src/world/RoadGenerator';
import { RoadPath } from '../src/world/RoadPath';
import type { TerrainQuery, WorldContext, WorldSystem, WorldView } from '../src/world/types';
import { worldOf } from './bare';

const query = new URLSearchParams(location.search);
const trackId = query.get('track') ?? 'haivan';
const only = hasWorld(trackId) ? (query.get('only')?.split(',') ?? null) : [];
const wants = (name: string): boolean => !only || only.includes(name);
const quality = GRAPHICS[(query.get('quality') as QualityLevel) ?? 'high'];
const modules = import.meta.glob(['../src/world/*.ts', '../src/effects/PostProcessing.ts']) as Record<string, () => Promise<Record<string, any>>>;
const optional = async (path: string, name: string): Promise<any> => {
  const loader = modules[path];
  if (!loader) return null;
  try {
    return (await loader())[name] ?? null;
  } catch (error) {
    console.warn(`${name} does not load yet: ${String(error).slice(0, 200)}`);
    return null;
  }
};

const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.setSize(innerWidth, innerHeight, false);
renderer.info.autoReset = false;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(56, innerWidth / innerHeight, 0.25, 30000);
const track = TRACKS.find((t) => t.id === trackId)!;
const path = new RoadPath(track);
const world = await worldOf(trackId);
const assets = new AssetManager('/');
// What the game does: compressed copies of the textures on Low and Medium. &ktx2=0 shows the WebP instead.
assets.setLimits({ ...textureLimits(quality, renderer), ...(query.get('ktx2') === '0' ? { blocks: null } : null) });
const sunDirection = new THREE.Vector3(0.85, 0.36, 0.3).normalize();

const WeatherSystem = query.get('sky') === 'plain' ? null : await optional('../src/world/WeatherSystem.ts', 'WeatherSystem');
// The new air shader needs the weather's own fog object, so it is only switched on together with it.
if (WeatherSystem) (await optional('../src/world/atmosphere.ts', 'installAtmosphere'))?.();
let weather: any = null;
let plainSun: THREE.DirectionalLight | null = null;
if (WeatherSystem) {
  try {
    weather = new WeatherSystem(renderer, scene, quality, world.weather);
    await weather.load(query.get('weather') ?? track.weather);
    sunDirection.copy(weather.sunDirection);
  } catch (error) {
    console.warn(`weather failed: ${String(error).slice(0, 300)}`);
    weather = null;
  }
}
if (!weather) {
  const sky = new THREE.Scene();
  sky.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { sun: { value: sunDirection } },
    vertexShader: 'varying vec3 p; void main(){p=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec3 p; uniform vec3 sun; void main(){vec3 d=normalize(p); float h=max(d.y,0.); vec3 c=mix(vec3(1.,.86,.68),vec3(.24,.42,.75),pow(h,.45)); if(d.y<0.) c=vec3(.05,.07,.04); float s=max(dot(d,sun),0.); c+=vec3(1.3,.8,.4)*pow(s,12.)+vec3(30.,22.,12.)*pow(s,900.); gl_FragColor=vec4(c,1.);}',
  })));
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(sky, 0, 0.1, 100).texture;
  scene.background = scene.environment;
  scene.fog = WeatherSystem ? null : new THREE.FogExp2(0xb4bcc4, 0.00022);
  plainSun = new THREE.DirectionalLight(0xffdcb0, 4);
  plainSun.castShadow = true;
  plainSun.shadow.mapSize.set(3072, 3072);
  Object.assign(plainSun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 1, far: 900 });
  plainSun.shadow.normalBias = 0.06;
  scene.add(plainSun, plainSun.target);
}

const simpleTerrain: TerrainQuery = {
  heightAt(x, z) {
    const n = path.nearest(x, z, 160);
    if (!n) return 0;
    const q = path.sampleAt(n.s);
    const left = n.d < 0;
    const o = Math.abs(n.d) - (left ? q.halfLeft : q.halfRight) - track.shoulder;
    const wall = path.wallHeight(n.s, left ? 'left' : 'right');
    if (o < 0) return q.y - 0.6;
    return wall > 0.5 ? q.y + wall + o * 0.7 : q.y - 0.3 - o * 0.6;
  },
  normalAt: (_x, _z, out) => out.set(0, 1, 0),
  masksAt: (_x, _z, out) => Object.assign(out, { forest: 1, rock: 0, sand: 0, flow: 0 }),
};
let terrain: any = null;
const TerrainGenerator = wants('terrain') ? await optional('../src/world/TerrainGenerator.ts', 'TerrainGenerator') : null;
if (TerrainGenerator) {
  terrain = new TerrainGenerator();
  await terrain.prepare({ assets, path, quality, world });
}
if (terrain && weather?.settle) await weather.settle(terrain, path);
const ctx: WorldContext = { scene, renderer, path, world, quality, assets, terrain: terrain ?? simpleTerrain, sunDirection };
const road = new RoadGenerator(() => terrain?.groundMaterial ?? null);
const systems: WorldSystem[] = [road];
if (terrain) systems.unshift(terrain);
for (const [key, file] of [['water', 'WaterSystem'], ['streams', 'Streams'], ['flora', 'VegetationSystem'], ['rocks', 'RockSystem'], ['landmarks', 'Landmarks']]) {
  if (!wants(key) || (key === 'water' && !world.water) || (key === 'streams' && !world.streams)) continue;
  const C = await optional(`../src/world/${file}.ts`, file);
  if (C) systems.push(new C());
}
if (wants('extras')) systems.push(...(world.extras?.() ?? []));
for (const system of systems) {
  const t0 = performance.now();
  await system.load(ctx);
  console.log(`[shot] ${system.constructor.name} loaded in ${(performance.now() - t0).toFixed(0)} ms`);
}

const box = new THREE.Mesh(new THREE.BoxGeometry(1.94, 1.1, 4.45), new THREE.MeshStandardMaterial({ color: 0xb0200f, roughness: 0.25, metalness: 0.3 }));
box.castShadow = true;
scene.add(box);
const PostProcessing = query.get('post') === '1' ? await optional('../src/effects/PostProcessing.ts', 'PostProcessing') : null;
const post = PostProcessing ? new PostProcessing(renderer, quality) : null;
post?.setSize(innerWidth, innerHeight);
if (post && weather) post.setGrade(weather.preset);

const player = new THREE.Vector3();
const state: WorldView = { camera, playerPosition: player, playerS: 0, playerSpeed: 0, time: 0, pixels: innerHeight };
function draw(dt = 1 / 60): void {
  state.time += dt;
  weather?.update(dt, camera, player, path.lookup(path.mist, state.playerS), state.playerS);
  if (plainSun) {
    plainSun.target.position.copy(player);
    plainSun.position.copy(player).addScaledVector(sunDirection, 400);
  }
  state.lamps = weather?.lampLight;
  if (post && weather?.preset.along) post.adapt(weather.exposure);
  for (const s of systems) s.update(dt, state);
  renderer.info.reset();
  if (post) post.render(scene, camera, dt, { speed: 0, boost: 0, focus: new THREE.Vector2(0.5, 0.5), reducedMotion: false });
  else renderer.render(scene, camera);
}
const stats = (): string => `calls ${renderer.info.render.calls} tris ${renderer.info.render.triangles} textures ${renderer.info.memory.textures} geometries ${renderer.info.memory.geometries}`;
function setPlayer(s: number, d = 0): void {
  path.toWorld(s, d, player);
  state.playerS = s;
  const q = path.sampleAt(s);
  box.position.copy(player);
  box.position.y += 0.6 + path.rampHeight(s, d);
  box.rotation.set(Math.atan(q.grade), q.heading, 0, 'YXZ');
}
function view(s: number, d = 0, o: { yaw?: number; pitch?: number; height?: number; back?: number; fov?: number; car?: boolean } = {}): string {
  setPlayer(s, d);
  box.visible = o.car !== false;
  const q = path.sampleAt(s);
  const back = o.back ?? 5.8;
  camera.fov = o.fov ?? 56;
  camera.updateProjectionMatrix();
  camera.position.set(player.x + Math.sin(q.heading) * back, player.y + (o.height ?? 2.3) - q.grade * back, player.z + Math.cos(q.heading) * back);
  camera.rotation.set(((o.pitch ?? -5) * Math.PI) / 180 + Math.atan(q.grade), q.heading + ((o.yaw ?? 0) * Math.PI) / 180, 0, 'YXZ');
  camera.updateMatrixWorld();
  for (let i = 0; i < 3; i++) draw();
  return stats();
}
function fly(eye: [number, number, number], target: [number, number, number], fov = 50): string {
  const n = path.nearest(eye[0], eye[2], 4000);
  if (n) setPlayer(n.s);
  camera.fov = fov;
  camera.updateProjectionMatrix();
  camera.position.set(...eye);
  camera.lookAt(...target);
  camera.updateMatrixWorld();
  for (let i = 0; i < 3; i++) draw();
  return stats();
}
function play(seconds: number, s: number): string {
  setPlayer(s);
  for (let t = 0; t < seconds; t += 1 / 30) {
    state.time += 1 / 30;
    for (const x of systems) x.update(1 / 30, state);
  }
  draw();
  return stats();
}
Object.assign(window, { view, fly, play, draw, stats, scene, camera, renderer, systems, terrain, weather, path, THREE });
view(60);
Object.assign(window, { ready: true });
