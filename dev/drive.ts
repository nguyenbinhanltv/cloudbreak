/**
 * Driving, camera and race rules on the bare road: no terrain, no plants, box cars. Keys as in the game.
 *   ?track=haivan (any id from GameConfig, its world need not exist)  &n=3 opponents  &level=normal  &hold  &s=1200 start there
 *   window.sim: { step(seconds, input), place(s, d, kmh), auto(on), until(s), state(), strip(...) }
 */
import * as THREE from 'three';
import { ChaseCamera } from '../src/camera/ChaseCamera';
import { AssetManager } from '../src/core/AssetManager';
import { GRAPHICS } from '../src/config/GraphicsConfig';
import { EventBus } from '../src/core/EventBus';
import { GameLoop } from '../src/core/GameLoop';
import { InputManager, createRawInput } from '../src/core/InputManager';
import { TRACKS } from '../src/config/GameConfig';
import { DEFAULT_SELECTION, DEFAULT_SETTINGS } from '../src/core/SaveData';
import type { RawInput } from '../src/core/types';
import { RaceManager } from '../src/racing/RaceManager';
import { RoadGenerator } from '../src/world/RoadGenerator';
import { RoadPath } from '../src/world/RoadPath';
import { worldOf } from './bare';

const query = new URLSearchParams(location.search);
const canvas = document.getElementById('c') as HTMLCanvasElement;
const label = document.getElementById('t')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.setSize(innerWidth, innerHeight, false);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa9bccb);
scene.fog = new THREE.FogExp2(0xa9bccb, 0.0011);
scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x465238, 1.6));
const sun = new THREE.DirectionalLight(0xffe0b8, 3);
sun.position.set(0.85, 0.5, 0.3);
scene.add(sun);
const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.3, 6000);
const track = TRACKS.find((t) => t.id === (query.get('track') ?? 'haivan'))!;
const path = new RoadPath(track);
// Only the look of the road counts here.
const world = await worldOf(track.id);
const road = new RoadGenerator();
await road.load({
  scene, renderer, path, world, quality: GRAPHICS.medium, assets: new AssetManager('/'), sunDirection: sun.position.clone().normalize(),
  terrain: { heightAt: () => 0, normalAt: (_x, _z, o) => o.set(0, 1, 0), masksAt: (_x, _z, o) => o },
});
const sea = new THREE.Mesh(new THREE.PlaneGeometry(20000, 20000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3c5a63, roughness: 0.6 }));
scene.add(sea);

const events = new EventBus();
const log: string[] = [];
events.tap((name, payload) => {
  log.push(`${name} ${JSON.stringify(payload, (_k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)).slice(0, 150)}`);
  const p = payload as { vehicle?: number; impact?: number };
  if (p.vehicle !== 0) return;
  if (name === 'land') chase.land(p.impact!);
  if (name === 'collision') chase.hit(p.impact!);
  if (name === 'boost:start') chase.kick(0.6);
  if (name === 'boost:level') chase.kick(1);
});
const race = new RaceManager(path, events, {
  ...DEFAULT_SELECTION, trackId: track.id, weatherId: track.weather, opponents: Number(query.get('n') ?? 3), difficulty: (query.get('level') as 'normal') ?? 'normal',
}, DEFAULT_SETTINGS, null);
const chase = new ChaseCamera(camera, path, DEFAULT_SETTINGS);
const input = new InputManager();
input.enabled = true;
const raw = createRawInput();
let forced: Partial<RawInput> | null = null;

const boxes = race.entries.map((e) => {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: e.paintHex, roughness: 0.3, metalness: 0.2 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.5, 4.4), paint);
  body.position.y = 0.5;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.42, 1.9), new THREE.MeshStandardMaterial({ color: 0x15181b, roughness: 0.15 }));
  cabin.position.set(0, 0.95, 0.15);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.05), new THREE.MeshBasicMaterial({ color: 0xff2a10 }));
  lamp.position.set(0, 0.66, 2.21);
  const lean = new THREE.Group();
  lean.add(body, cabin, lamp);
  const wheels = [-1, 1, -1, 1].map((x, i) => {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.28, 18).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x111111 }));
    w.position.set(x * 0.83, 0.35, i < 2 ? -1.35 : 1.35);
    g.add(w);
    return w;
  });
  g.add(lean);
  scene.add(g);
  return { g, lean, lamp, wheels };
});

const loop = new GameLoop({
  fixed: (dt) => race.fixed(dt, raw),
  frame: (dt, alpha) => {
    input.read(raw);
    if (forced) Object.assign(raw, forced);
    race.frame(alpha);
    race.entries.forEach((e, i) => {
      const t = e.vehicle.telemetry;
      const b = boxes[i];
      b.g.position.copy(t.position);
      b.g.quaternion.copy(t.quaternion);
      b.lean.rotation.set(t.bodyPitch, 0, t.bodyRoll);
      b.lean.position.y = t.bodyHeave;
      (b.lamp.material as THREE.MeshBasicMaterial).color.setRGB(t.brake > 0.05 ? 6 : 0.7, 0.1, 0.05);
      b.wheels.forEach((w, k) => (w.rotation.y = k < 2 ? -t.steerAngle : 0));
    });
    const t = race.player.telemetry;
    chase.update(dt * loop.timeScale, t);
    label.textContent = `${race.phase} ${race.time.toFixed(2)}  s ${t.s.toFixed(0)} d ${t.d.toFixed(2)}  ${(t.speed * 3.6).toFixed(0)} km/h g${t.gear}\n` +
      `slip ${((t.slipAngle * 180) / Math.PI).toFixed(1)}°  ${t.drifting ? 'DRIFT ' + t.driftDistance.toFixed(0) + ' m' : ''}  E ${t.energy.toFixed(0)} boost ${t.boostLevel}\n` +
      `P${race.snapshot.position}/${race.entries.length} ${race.entries.map((e) => `${e.name} ${e.vehicle.telemetry.s.toFixed(0)}`).join(' | ')}\n` + log.slice(-6).join('\n');
    renderer.render(scene, camera);
  },
});
const sim = {
  race, camera, chase, log, loop, path,
  step(seconds: number, i: Partial<RawInput> | null = null) {
    forced = i;
    for (let k = 0; k < Math.round(seconds * 60); k++) loop.advance(1 / 60);
    forced = null;
    return sim.state();
  },
  place(s: number, d = 0, kmh = 0) {
    race.player.reset(s, d, kmh / 3.6);
    race.player.interpolate(1);
    chase.snap();
  },
  auto: (on = true) => void (race.autoDrive = on),
  until(s: number, limit = 100) {
    let t = 0;
    while (race.player.telemetry.s < s && t < limit) {
      loop.advance(1 / 60);
      t += 1 / 60;
    }
    return sim.state();
  },
  state: () => label.textContent!,
};
Object.assign(window, { sim, ready: true });
race.startCountdown();
if (query.has('s')) sim.place(Number(query.get('s')));
if (query.has('hold')) loop.advance(1 / 60);
else loop.start();
