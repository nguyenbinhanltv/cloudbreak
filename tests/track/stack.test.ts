import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Soundscape } from '../../src/audio/Soundscape';
import { ChaseCamera } from '../../src/camera/ChaseCamera';
import { VEHICLES } from '../../src/config/VehicleConfig';
import { EventBus } from '../../src/core/EventBus';
import { DEFAULT_SELECTION, DEFAULT_SETTINGS } from '../../src/core/SaveData';
import type { GameEventName, RawInput } from '../../src/core/types';
import { OpponentAI, PERSONALITIES } from '../../src/racing/OpponentAI';
import { RaceManager } from '../../src/racing/RaceManager';
import { RacingLine } from '../../src/racing/RacingLine';
import { Vehicle } from '../../src/vehicle/Vehicle';
import { ChunkManager } from '../../src/world/ChunkManager';
import type { TerrainQuery } from '../../src/world/types';
import { RoadPath } from '../../src/world/RoadPath';
import { DT, HeadlessRace, NEUTRAL, Recorder, testTrack } from '../../tools/sim-kit';
import { trackProblems } from '../../tools/track-rules';
import { hillside, legOf, LEGS, STACK, stackPath as path } from './stack';

const idle = (o: Partial<RawInput> = {}): RawInput => ({ throttle: 0, brake: 0, steer: 0, analogSteer: false, drift: false, nitro: false, ...o });
const line = new RacingLine(path, VEHICLES[0]);
/** Middle of the straight part of every leg. */
const middles = Array.from({ length: LEGS }, (_, i) => {
  const on: number[] = [];
  for (let s = 0; s <= STACK.length; s++) if (legOf(s) === i) on.push(s);
  return on[on.length >> 1];
});
/** The station on the next leg that is nearest on the plan. */
function below(s: number): number {
  const q = path.sampleAt(s);
  let best = Infinity;
  let at = 0;
  for (let t = 0; t <= STACK.length; t++) {
    if (legOf(t) !== legOf(s) + 1) continue;
    const p = path.sampleAt(t);
    const d = Math.hypot(p.x - q.x, p.z - q.z);
    if (d < best) [best, at] = [d, t];
  }
  return at;
}

function setup(opponents: number) {
  const events = new EventBus();
  const seen: { name: GameEventName; payload: unknown }[] = [];
  events.tap((name, payload) => seen.push({ name, payload: { ...payload } }));
  const race = new RaceManager(path, events, { ...DEFAULT_SELECTION, trackId: 'stack', weatherId: 'golden-hour', mode: 'quick', opponents }, DEFAULT_SETTINGS, null);
  race.startCountdown();
  const step = (seconds: number, raw = idle(), each?: () => void): void => {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      race.fixed(DT, raw);
      each?.();
    }
  };
  return { race, seen, step };
}

describe('a road that passes above itself', () => {
  it('is one that could really be built', () => {
    expect(trackProblems(STACK, path)).toEqual([]);
    const s = middles[2];
    const other = path.sampleAt(below(s));
    const here = path.sampleAt(s);
    expect(Math.hypot(other.x - here.x, other.z - here.z)).toBeLessThan(60);
    expect(here.y - other.y).toBeGreaterThan(25);
  });

  it('keeps every place on its own leg', () => {
    const road = { s: 0, d: 0 };
    const world = new Vector3();
    for (let s = path.sMin + 6; s < path.sMax - 6; s += 5) {
      for (const d of [-7, -3, 0, 4, 7]) {
        for (const hint of [-15, 0, 15]) {
          path.toWorld(s, d, world);
          path.project(world.x, world.z, s + hint, road);
          expect(Math.abs(road.s - s) + Math.abs(road.d - d)).toBeLessThan(0.1);
        }
      }
    }
  });

  it('tells the leg by the height where only a point in space is known', () => {
    for (const s of middles.slice(0, -1)) {
      const low = path.sampleAt(below(s));
      const high = path.sampleAt(s);
      // Right between the two on the plan, a little nearer to the wrong one.
      const at = (u: number, y: number): number => legOf(path.nearest(high.x + (low.x - high.x) * u, high.z + (low.z - high.z) * u, 80, y)!.s);
      expect(at(0.53, high.y)).toBe(legOf(s));
      expect(at(0.47, low.y)).toBe(legOf(s) + 1);
      // A place on the plan alone goes to whatever is nearest there.
      expect(legOf(path.nearest(low.x, low.z, 80)!.s)).toBe(legOf(s) + 1);
    }
  });

  it('is raced to the end by everybody, checkpoint after checkpoint, never the wrong way', () => {
    const { race, seen, step } = setup(7);
    race.autoDrive = true;
    const camera = new PerspectiveCamera(58, 16 / 9, 0.1, 1000);
    const chase = new ChaseCamera(camera, path, DEFAULT_SETTINGS);
    race.frame(1);
    chase.snap();
    let last = -Infinity;
    let jump = 0;
    let away = 0;
    let low = Infinity;
    let frame = 0;
    for (let i = 0; i < 200 && race.entries.some((e) => e.finishTime === null); i++) {
      step(1, idle(), () => {
        const t = race.player.telemetry;
        if (Number.isFinite(last)) jump = Math.max(jump, Math.abs(t.s - last));
        last = t.s;
        if (++frame % 2) return;
        race.frame(1);
        chase.update(2 * DT, t);
        away = Math.max(away, camera.position.distanceTo(t.position));
        const n = path.nearest(camera.position.x, camera.position.z, 40, camera.position.y)!;
        low = Math.min(low, camera.position.y - path.surfaceY(n.s, 0));
      });
    }
    for (const e of race.entries) expect(e.finishTime, `${e.name} finishes`).not.toBeNull();
    // No step is longer than a car can drive in it.
    expect(jump).toBeLessThan(0.9);
    expect(seen.filter((e) => e.name === 'checkpoint').map((e) => (e.payload as { index: number }).index)).toEqual(STACK.checkpoints.map((_, i) => i));
    expect(seen.filter((e) => e.name === 'wrongWay')).toHaveLength(0);
    expect(away).toBeLessThan(14);
    expect(low).toBeGreaterThan(0.4);
  });

  it('knows the wrong way on every leg, although every second one leads back', () => {
    for (const s of middles) {
      const { race, seen, step } = setup(0);
      step(3.7);
      const wrong = (): boolean[] => seen.filter((e) => e.name === 'wrongWay').map((e) => (e.payload as { active: boolean }).active);
      race.player.reset(s, 0, 25);
      step(2, idle({ throttle: 0.5 }));
      expect(wrong()).toEqual([]);
      race.player.reset(s, 0, 0);
      race.player.physics.yaw += Math.PI;
      race.player.physics.resync();
      step(4, idle({ throttle: 0.6 }));
      expect(wrong()).toEqual([true]);
    }
  });

  it('puts a car back on the leg it was on', () => {
    for (const s of middles) {
      for (const d of [-7.2, 7.2]) {
        const { race, step } = setup(0);
        step(3.7);
        race.player.reset(s, d, 8);
        step(0.5);
        race.respawnPlayer();
        race.frame(1);
        const t = race.player.telemetry;
        expect(Math.abs(t.s - s)).toBeLessThan(40);
        expect(Math.abs(t.position.y - path.sampleAt(t.s).y)).toBeLessThan(1.5);
      }
    }
  });
});

describe('a car on another leg', () => {
  it('does not exist for a driver: he drives exactly as if he were alone', () => {
    for (const s of middles.slice(0, -2)) {
      const drive = (ghosts: boolean): number[] => {
        const events = new Recorder();
        const make = (id: number, at: number): Vehicle => {
          const car = new Vehicle({ id, isPlayer: false, spec: VEHICLES[0], path, events, wetnessAt: () => 0 });
          car.reset(at, line.offsetAt(at), 30);
          return car;
        };
        const me = make(1, s - 60);
        const others = ghosts ? [make(2, below(s - 60)), make(3, below(s)), make(4, below(s + 20))] : [];
        const ai = new OpponentAI({ vehicle: me, path, line, personality: PERSONALITIES[0], difficulty: 'hard', seed: 3 });
        for (let t = 0; t < 4; t += DT) {
          for (const other of others) other.step(DT, { ...NEUTRAL, brake: 1 });
          me.step(DT, ai.update(DT, [me, ...others]));
        }
        return [me.physics.s, me.physics.d, me.physics.speed];
      };
      expect(drive(true)).toEqual(drive(false));
    }
  });

  it('brings no reward for passing it', () => {
    const { race, seen, step } = setup(3);
    step(3.7);
    // The rivals stand on the leg below while the player drives by above them.
    const s = middles[2];
    race.player.reset(s - 80, 0, 30);
    race.entries.filter((e) => !e.vehicle.isPlayer).forEach((e, i) => e.vehicle.reset(below(s - 20 + i * 25), 0, 0));
    seen.length = 0;
    for (let i = 0; i < 4; i++) step(1, idle({ throttle: 0.3 }));
    const kinds = seen.filter((e) => e.name === 'reward').map((e) => (e.payload as { vehicle: number; kind: string })).filter((r) => r.vehicle === race.player.id).map((r) => r.kind);
    for (const kind of ['overtake', 'nearMiss', 'slipstream']) expect(kinds).not.toContain(kind);
    expect(seen.filter((e) => e.name === 'collision')).toHaveLength(0);
  });

  it('nobody stands still in a long field', () => {
    const race = new HeadlessRace({ difficulty: 'hard', drivers: [0, 1, 2, 3, 4, 5, 6], path, line }).run(200);
    for (const e of race.entries) {
      expect(Number.isFinite(e.time), `${e.name} finishes`).toBe(true);
      expect(e.still).toBeLessThan(2);
    }
  });
});

describe('what can be seen from above', () => {
  const material = new MeshBasicMaterial();
  /** A small house at the middle of every leg, and some down in the valley. */
  const spots = middles.map((s) => path.sampleAt(s)).map(({ x, y, z }) => new Vector3(x, y, z));
  for (const x of [-420, -640]) for (const z of [-200, 0]) spots.push(new Vector3(x, hillside.heightAt(x, z), z));
  const houses = spots.map(({ x, y, z }) => {
    const mesh = new Mesh(new BoxGeometry(8, 5, 8), material);
    mesh.position.set(x, y + 2.5, z);
    return mesh;
  });
  const bake = async (down: boolean): Promise<Set<string>> => {
    const root = new Group();
    for (const mesh of houses) {
      mesh.layers.mask = 1;
      root.add(mesh);
    }
    const chunks = new ChunkManager(path, hillside, down);
    chunks.collect(root);
    await chunks.bake();
    const seen = new Set<string>();
    for (let s = 0; s <= STACK.length; s += 32) {
      chunks.update(s);
      houses.forEach((mesh, i) => { if (mesh.layers.mask) seen.add(`${s} ${i}`); });
    }
    chunks.dispose();
    return seen;
  };
  /** Straight looks over the hillside from both edges of the road. */
  const truly = (): string[] => {
    const eye = new Vector3();
    const out: string[] = [];
    for (let s = 0; s <= STACK.length; s += 32) {
      houses.forEach((mesh, i) => {
        const open = [-7, 7].some((d) => {
          path.toWorld(s, d, eye);
          eye.y += 2.3;
          for (let u = 0.02; u < 0.98; u += 0.02) {
            const x = eye.x + (mesh.position.x - eye.x) * u;
            const z = eye.z + (mesh.position.z - eye.z) * u;
            if (hillside.heightAt(x, z) > eye.y + (mesh.position.y + 2 - eye.y) * u) return false;
          }
          return true;
        });
        if (open) out.push(`${s} ${i}`);
      });
    }
    return out;
  };

  it('is never left out of the picture', async () => {
    const seen = await bake(true);
    expect(truly().filter((key) => !seen.has(key))).toEqual([]);
  });

  it('includes what only the outer lane sees past a spur of rock', async () => {
    const road = new RoadPath(testTrack({ length: 600, half: 6 }));
    // The rock reaches almost to the middle of the road, as in a bend round a cliff.
    const spur: TerrainQuery = { ...hillside, heightAt: (x, z) => (x < 4 && Math.abs(z + 44) < 5 ? 60 : -1) };
    const show = async (down: boolean): Promise<boolean> => {
      const house = new Mesh(new BoxGeometry(6, 3, 6), material);
      house.position.set(-20, 1, -400);
      const chunks = new ChunkManager(road, spur, down);
      chunks.collect(house);
      await chunks.bake();
      chunks.update(0);
      return house.layers.mask !== 0;
    };
    expect(await show(false)).toBe(false);
    expect(await show(true)).toBe(true);
  });
});

describe('sound on a stack', () => {
  it('follows zones and points, and is silent where the plan says nothing', () => {
    const at = middles[3];
    const scape = new Soundscape(path, { everywhere: { pines: 0.5 }, points: [{ kind: 'waterfall', s: at, d: 12, size: 0.6 }, { kind: 'herd', s: at, d: -20, reach: 60 }] });
    const camera = new PerspectiveCamera();
    const listen = (s: number, d = 0) => {
      const spot = new Vector3();
      path.toWorld(s, d, spot);
      camera.position.copy(spot).setY(spot.y + 2);
      camera.rotation.set(0, path.sampleAt(s).heading, 0);
      camera.updateMatrixWorld();
      const frame = { camera, player: { s, d }, rain: 0 } as unknown as Parameters<Soundscape['listen']>[0];
      scape.listen(frame);
      return { ...frame, place: { ...frame.place! } };
    };
    const here = listen(at);
    expect(here.ocean).toBe(0);
    expect(here.place.pines).toBeCloseTo(0.5, 6);
    expect(here.place.cicadas).toBe(0);
    // On the right side, loud, and louder than from further up the road.
    expect(here.place.fallPan).toBeGreaterThan(0.3);
    expect(here.place.fall).toBeGreaterThan(listen(at - 120).place.fall * 2);
    expect(listen(at, 6).place.fall).toBeGreaterThanOrEqual(here.place.fall);
    expect(here.place.bells).toBeGreaterThan(0.1);
    expect(listen(at - 80).place.bells).toBe(0);
  });
});
