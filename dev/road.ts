/**
 * Road and rocks without the rest of the world.
 *   ?track=demo (default): every barrier kind in turn, straight and in bends; or the id of any track
 *   &look=dry|wet|harvest|pines   road look of the demo and of tracks that have no world yet
 *   &rocks=granite|karst|tors   loose rocks and cut faces as well; plain = a place without either   &stone=<surface set>   &quality=high
 *   &rack=1    with rocks: every loose rock of the set in a row on a plain, look with rack(first, back, height, fov)
 *   view(s, d, {yaw, pitch, height, back, car})   the driver's camera
 *   free(s, d, height, s2, d2, height2, fov)      any eye and target in road coordinates
 */
import * as THREE from 'three';
import { AssetManager } from '../src/core/AssetManager';
import { GRAPHICS } from '../src/config/GraphicsConfig';
import { TRACKS } from '../src/config/GameConfig';
import type { QualityLevel } from '../src/core/types';
import type { BarrierKind, BarrierRun, TrackDefinition } from '../src/tracks/types';
import type { TrackWorld } from '../src/tracks/world';
import { hasWorld, loadWorld } from '../src/tracks/worlds';
import type { RoadLook } from '../src/world/plans/road';
import type { LooseModels, RockPlan } from '../src/world/plans/rocks';
import { RoadGenerator } from '../src/world/RoadGenerator';
import { RoadPath } from '../src/world/RoadPath';
import { RockSystem } from '../src/world/RockSystem';
import { BLOCKY_CUTS, KARST_CUTS, KARST_ROCKS, ROUNDED_BLOCKS, ROUND_TORS } from '../src/world/rocks/models';
import type { TerrainQuery, WorldContext } from '../src/world/types';

const query = new URLSearchParams(location.search);
const id = query.get('track') ?? 'demo';

/** Every kind once on a straight and once in a bend, each next to a wall and next to another low barrier. */
function demoTrack(): TrackDefinition {
  const run = (side: 'left' | 'right', list: [BarrierKind, number][]): BarrierRun[] => {
    let from = -40;
    return list.map(([kind, length]) => ({ side, kind, from, to: (from += length) }));
  };
  return {
    ...TRACKS.find((t) => t.id === 'haivan')!,
    id: 'demo', length: 700, leadIn: 40, runOff: 40, startHeadingDeg: 0, startElevation: 40, checkpoints: [], ramps: [], views: undefined,
    bends: [{ from: 330, to: 450, dir: 'L', radius: 55, ease: 30 }, { from: 480, to: 600, dir: 'R', radius: 45, ease: 30 }],
    grade: [[-40, 0.02], [700, 0.05]],
    width: [{ s: -40, left: 6, right: 6 }, { s: 700, left: 6, right: 6 }],
    zones: [{ id: 'a', name: { en: '', vi: '' }, from: -40, to: 700, canopy: 0.2, mist: 0, wetness: query.get('look') === 'wet' ? 0.6 : 0, uphill: 'left' }],
    barriers: [
      ...run('left', [['bank', 120], ['concretewall', 80], ['stonewall', 60], ['rockcut', 60], ['blocks', 60], ['bank', 90], ['concretewall', 110], ['bank', 200]]),
      ...run('right', [['blocks', 80], ['stoneparapet', 80], ['fence', 90], ['parapet', 40], ['wbeam', 40], ['blocks', 100], ['stoneparapet', 80], ['concretewall', 60], ['fence', 210]]),
    ],
  };
}
const LOOKS: Record<string, RoadLook> = {
  dry: {
    asphalt: { tint: [1.5, 1.42, 1.3], patches: 0.4, patchTone: 0.6, cracks: 0.6, dust: { colour: [0.3, 0.23, 0.15], amount: 0.3 } },
    lines: { centre: { colour: 'white' }, wear: 0.7 }, edge: { colour: [0.42, 0.36, 0.26], width: 1.4, amount: 0.8 }, masonry: { moss: 0, stains: 0.35 }, hillside: [0.25, 0.2, 0.12],
  },
  wet: { asphalt: { tint: [0.8, 0.82, 0.85] }, masonry: { moss: 1, stains: 1, parapet: { paint: [0.66, 0.65, 0.6], ends: [0.5, 0.045, 0.03] } } },
  harvest: {
    asphalt: { tint: [1.25, 1.2, 1.12], cracks: 0.45, dust: { colour: [0.24, 0.17, 0.1], amount: 0.22 } }, edge: { colour: [1, 1, 1], width: 1.6, amount: 0.9, surface: 'stubble' },
    masonry: { moss: 0.5, stains: 0.6, earth: 'redearth', concreteWall: 'panels', blocks: { paint: [0.66, 0.65, 0.6], top: [0.5, 0.045, 0.03] } },
  },
  pines: {
    asphalt: { tint: [1.1, 1.05, 1] }, edge: { colour: [1, 1, 1], width: 1.9, amount: 1, surface: 'pinefloor', crown: 0.45 }, masonry: { moss: 0.3, stains: 0.5 },
    shoulder: { surface: 'pinefloor', drain: false },
  },
};
const shape = query.get('rocks');
const models: LooseModels = shape === 'karst' ? KARST_ROCKS : shape === 'tors' ? ROUND_TORS : ROUNDED_BLOCKS;
const rackMode = query.get('rack') === '1';
const names = [...new Set([...models.small, ...models.middle, ...models.large, ...models.slabs, ...(models.shore ?? []), ...(models.stacks ?? [])])];
const rackSpot = (i: number): [x: number, z: number] => [-400 + i * 14, 400];
const DRY_ROCK: RockPlan = shape === 'plain' ? { look: { surface: query.get('stone') as 'granite' ?? 'granite' } } : {
  look: { surface: query.get('stone') as 'granite' ?? 'granite', streaks: 0.6 },
  cuts: shape === 'karst' ? KARST_CUTS : BLOCKY_CUTS,
  loose: rackMode
    ? { models, slopes: null, compose: (kit) => names.forEach((name, i) => kit.lay(name, ...rackSpot(i), { yaw: 0.5, lean: 0, sink: 0 })) }
    : { models },
};
const track = id === 'demo' ? demoTrack() : TRACKS.find((t) => t.id === id)!;
const world = !hasWorld(id) ? ({ road: LOOKS[query.get('look') ?? 'dry'], rocks: DRY_ROCK } as unknown as TrackWorld) : await loadWorld(id);

const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.setSize(innerWidth, innerHeight, false);
const scene = new THREE.Scene();
const sky = new THREE.Scene();
sky.add(
  new THREE.Mesh(
    new THREE.SphereGeometry(10, 32, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 p; void main(){p=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec3 p; void main(){vec3 d=normalize(p); float h=max(d.y,0.); vec3 c=mix(vec3(1.1,.86,.62),vec3(.22,.42,.8),pow(h,.45)); if(d.y<0.) c=vec3(.05,.07,.04); float s=max(dot(d,normalize(vec3(.9,.38,-.2))),0.); c+=vec3(1.6,1.,.5)*pow(s,12.)+vec3(30.,22.,12.)*pow(s,900.); gl_FragColor=vec4(c,1.);}',
    }),
  ),
);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(sky, 0, 0.1, 100).texture;
scene.background = scene.environment;
// Not FogExp2: that one stands for the air of the weather system, which this page does not have.
scene.fog = new THREE.Fog(0xb9bfc4, 100, 3000);
const path = new RoadPath(track);
const sunDirection = new THREE.Vector3(0.9, 0.38, -0.2).normalize();
const sun = new THREE.DirectionalLight(0xffdcb0, 4.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 400 });
sun.shadow.normalBias = 0.05;
scene.add(sun, sun.target);
const terrain: TerrainQuery = {
  heightAt(x, z) {
    if (rackMode && z > 380) return 0;
    const n = path.nearest(x, z, 90);
    if (!n) return -20;
    const q = path.sampleAt(n.s);
    const left = n.d < 0;
    const e = (left ? q.halfLeft : q.halfRight) + track.shoulder;
    const o = Math.abs(n.d) - e;
    const wall = path.wallHeight(n.s, left ? 'left' : 'right');
    if (o < 0) return q.y - 0.6;
    return wall > 0.5 ? q.y + wall + o * 0.8 : q.y - 0.3 - o * 0.65;
  },
  normalAt: (_x, _z, out) => out.set(0, 1, 0),
  masksAt: (_x, _z, out) => Object.assign(out, { forest: 1, rock: 0, sand: 0, flow: 0 }),
};
const camera = new THREE.PerspectiveCamera(56, innerWidth / innerHeight, 0.2, 6000);
const road = new RoadGenerator();
const ctx: WorldContext = { scene, renderer, path, world, quality: GRAPHICS[(query.get('quality') as QualityLevel) ?? 'high'], assets: new AssetManager('/'), terrain, sunDirection };
await road.load(ctx);
const rocks = shape ? new RockSystem() : null;
await rocks?.load(ctx);
if (rackMode) {
  const plain = new THREE.Mesh(new THREE.PlaneGeometry(600, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6b6455, roughness: 1 }));
  plain.position.set(-300, 0, 400);
  plain.receiveShadow = true;
  scene.add(plain);
}
function rack(first = 0, back = 24, height = 5, fov = 45): string {
  const [x, z] = rackSpot(first + 1.5);
  box.visible = false;
  camera.fov = fov;
  camera.updateProjectionMatrix();
  camera.position.set(x, height, z + back);
  camera.lookAt(x, 1.5, z);
  return draw(new THREE.Vector3(x, 0, z));
}
const box = new THREE.Mesh(new THREE.BoxGeometry(1.94, 1.1, 4.45), new THREE.MeshStandardMaterial({ color: 0xb0200f, roughness: 0.3, metalness: 0.3 }));
box.castShadow = true;
scene.add(box);
function view(s: number, d = 0, o: { yaw?: number; pitch?: number; height?: number; back?: number; car?: boolean } = {}): string {
  const p = new THREE.Vector3();
  path.toWorld(s, d, p);
  const h = path.sampleAt(s).heading;
  box.position.copy(p).add(new THREE.Vector3(0, 0.6 + path.rampHeight(s, d), 0));
  box.rotation.set(Math.atan(path.sampleAt(s).grade), h, 0, 'YXZ');
  box.visible = o.car !== false;
  const back = o.back ?? 5.8;
  camera.position.set(p.x + Math.sin(h) * back, p.y + (o.height ?? 2.3), p.z + Math.cos(h) * back);
  camera.rotation.set(((o.pitch ?? -5) * Math.PI) / 180 + Math.atan(path.sampleAt(s).grade) * 0.8, h + ((o.yaw ?? 0) * Math.PI) / 180, 0, 'YXZ');
  return draw(p);
}
function draw(p: THREE.Vector3): string {
  sun.target.position.copy(p);
  sun.position.copy(p).addScaledVector(sunDirection, 200);
  camera.updateMatrixWorld();
  const seen = { camera, playerPosition: p, playerS: 0, playerSpeed: 0, time: 0, pixels: innerHeight };
  road.update(0, seen);
  rocks?.update(0, seen);
  renderer.render(scene, camera);
  return `calls ${renderer.info.render.calls} tris ${renderer.info.render.triangles}`;
}
function free(s: number, d: number, height: number, s2: number, d2: number, height2: number, fov = 50): string {
  const eye = new THREE.Vector3();
  const target = new THREE.Vector3();
  path.toWorld(s, d, eye);
  path.toWorld(s2, d2, target);
  eye.y += height;
  target.y += height2;
  box.visible = false;
  camera.fov = fov;
  camera.updateProjectionMatrix();
  camera.position.copy(eye);
  camera.lookAt(target);
  return draw(target);
}
/** Triangles of every part of the road per metre of road. */
function costs(): Record<string, number> {
  const out: Record<string, number> = {};
  road.group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && !mesh.parent!.name.endsWith('_far')) out[mesh.name || 'studs'] = Math.round((out[mesh.name || 'studs'] ?? 0) + (mesh.geometry.index?.count ?? 0) / 3);
  });
  return out;
}
/** Moves the sun: degrees clockwise from north and above the horizon. */
function light(azimuth: number, elevation: number): void {
  const a = THREE.MathUtils.degToRad(azimuth);
  const e = THREE.MathUtils.degToRad(elevation);
  sunDirection.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}
Object.assign(window, { view, free, rack, light, costs, path, road, rocks, scene, camera, renderer, THREE, ready: true });
view(100);
