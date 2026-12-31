/**
 * Small plays for the audio system: a fake car with a believable gearbox, a chase camera, rivals, and a script.
 * Used by dev/audio.html, both for listening and for the offline renders of tools/audio-render.mjs.
 */
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { VEHICLES } from '../../src/config/VehicleConfig';
import type { AudioFrame, AudioManager } from '../../src/audio/AudioManager';
import { silentPlace } from '../../src/audio/dsp/places';
import type { BoostLevel, GameEventMap, GameEventName, SurfaceKind, VehicleTelemetry, WheelTelemetry } from '../../src/core/types';

/** The gearbox and the forces of the real cars (VehicleConfig.ts), without anything that is not heard. */
const TOP = [16.5, 26, 35.5, 45, 54.5, 64, 80];
const DRAG = 0.00097;
const BOOST = [{ thrust: 0, top: 65 }, { thrust: 6, top: 69.4 }, { thrust: 8.5, top: 72.5 }, { thrust: 11, top: 75 }] as const;

const wheel = (): WheelTelemetry => ({ position: new Vector3(), spin: 0, suspension: 0, slip: 0, contact: true });

export class FakeCar implements VehicleTelemetry {
  spec = VEHICLES[0];
  readonly position = new Vector3();
  readonly quaternion = new Quaternion();
  readonly velocity = new Vector3();
  s = 0;
  d = 0;
  speed = 0;
  forwardSpeed = 0;
  lateralSpeed = 0;
  slipAngle = 0;
  yawRate = 0;
  steerAngle = 0;
  longAccel = 0;
  latAccel = 0;
  throttle = 0;
  brake = 0;
  rpm = 0;
  gear = 1;
  grounded = true;
  airTime = 0;
  drifting = false;
  driftDistance = 0;
  energy = 60;
  boostLevel: BoostLevel = 0;
  bodyRoll = 0;
  bodyPitch = 0;
  bodyHeave = 0;
  aero = 0;
  scraping = 0;
  rubAhead = 0;
  rubRight = 0;
  surface: SurfaceKind = 'asphalt';
  wetness = 0.25;
  readonly wheels = [wheel(), wheel(), wheel(), wheel()] as const;
  private shifting = 0;

  constructor(readonly id: number, readonly isPlayer: boolean, d: number, private readonly emit: Stage['emit']) {
    this.d = d;
  }

  /** Throttle and brake 0..1. `neutral` lets the engine rev freely. */
  drive(dt: number, throttle: number, brake = 0, neutral = false): void {
    this.throttle = throttle;
    this.brake = brake;
    this.shifting -= dt;
    let revs: number;
    if (neutral) revs = throttle;
    else {
      const { thrust, top } = BOOST[this.boostLevel];
      const extra = thrust * Math.min(1, Math.max(0, (top - this.speed) / 6));
      const pull = throttle * Math.min(6.8, 280 / Math.max(1, this.speed)) * (this.shifting > 0 ? 0.35 : 1);
      this.longAccel = pull + extra - brake * 14.5 - DRAG * this.speed ** 2 - (throttle < 0.1 ? 1.5 : 0.15);
      this.speed = Math.max(0, this.speed + this.longAccel * dt);
      if (this.shifting <= 0) {
        if (this.gear < 7 && this.speed > TOP[this.gear - 1] * 0.97) this.shift(1);
        else if (this.gear > 1 && this.speed < TOP[this.gear - 2] * (throttle > 0.5 ? 0.86 : 0.74)) this.shift(-1);
      }
      const ratio = this.speed / TOP[this.gear - 1];
      revs = (Math.max(ratio, 0.1125) - 0.1125) / 0.8875;
      if (this.gear === 1) revs = Math.max(revs, throttle * 0.42 * (1 - ratio));
    }
    this.rpm += (Math.min(1, Math.max(0, revs)) - this.rpm) * (1 - Math.exp(-dt / (neutral ? 0.13 : this.shifting > 0 ? 0.05 : 0.035)));
  }

  /** Rolling in the right gear, as if it had been driving for a while. */
  roll(speed: number): void {
    this.speed = speed;
    this.gear = 1 + TOP.findIndex((top) => speed < top * 0.95);
    this.rpm = (speed / TOP[this.gear - 1] - 0.1125) / 0.8875;
  }

  place(dt: number): void {
    this.s += this.speed * dt;
    this.position.set(this.d, 0, -this.s);
    this.velocity.set(0, 0, -this.speed);
    this.forwardSpeed = this.speed;
  }

  slide(amount: number): void {
    this.wheels[0].slip = this.wheels[1].slip = amount * 0.55;
    this.wheels[2].slip = this.wheels[3].slip = amount;
    this.drifting = amount > 0.2;
  }

  private shift(step: 1 | -1): void {
    this.gear += step;
    this.shifting = step > 0 ? 0.16 : 0.08;
    this.emit('gear', { vehicle: this.id, gear: this.gear, up: step > 0 });
  }
}

export class Stage {
  readonly player: FakeCar;
  readonly rivals: FakeCar[] = [];
  readonly frame: AudioFrame;
  readonly camera = new PerspectiveCamera(58, 16 / 9, 0.1, 1000);
  /** Metres behind the car. */
  cameraDistance = 5.8;
  private readonly fired = new Set<string>();

  constructor(readonly audio: AudioManager, rivals: number) {
    this.player = new FakeCar(0, true, -1.5, this.emit);
    for (let i = 0; i < rivals; i++) this.rivals.push(new FakeCar(i + 1, false, i % 2 ? -2 : 2.5, this.emit));
    this.frame = { camera: this.camera, player: this.player, opponents: this.rivals, ocean: 0.2, forest: 0.6, rain: 0, tunnel: 0, wall: 0.35, train: null, paused: false };
  }

  readonly emit = <K extends GameEventName>(name: K, payload: GameEventMap[K]): void => this.audio.onEvent(name, payload);

  /** True once, when the play passes `at`. */
  readonly cue = (t: number, at: number, key: string | number = at): boolean => {
    if (t < at || this.fired.has(String(key))) return false;
    this.fired.add(String(key));
    return true;
  };

  step(dt: number): void {
    if (!this.frame.paused) {
      this.player.place(dt);
      for (const car of this.rivals) car.place(dt);
      this.camera.position.set(this.player.d * 0.8, 2.3, this.player.position.z + this.cameraDistance);
      this.camera.lookAt(this.player.d * 0.8, 1, this.player.position.z - 20);
      this.camera.updateMatrixWorld();
    }
    this.audio.update(dt, this.frame);
  }
}

export interface Scenario {
  seconds: number;
  rivals?: number;
  /** Runs before the race exists. Default: startRace(). */
  begin?: (audio: AudioManager) => void;
  run: (stage: Stage, t: number, dt: number) => void;
}

const FRONT = new Vector3(0, 0, 1);

export const SCENARIOS: Record<string, Scenario> = {
  /** Idle, full throttle through all gears, lift, brake down again. */
  pull: {
    seconds: 25,
    run: ({ player, frame }, t, dt) => {
      frame.ocean = frame.forest = frame.wall = 0;
      player.drive(dt, t > 1.5 && t < 18 ? 1 : 0, t > 19.5 ? 0.7 : 0);
    },
  },
  /** Engine alone on the grid: blips and the limiter. */
  revs: {
    seconds: 9,
    run: ({ player }, t, dt) => player.drive(dt, (t > 1 && t < 1.35) || (t > 2 && t < 2.4) || (t > 3.4 && t < 6.4) ? 1 : 0, 0, true),
  },
  drift: {
    seconds: 10,
    run: ({ player, emit, cue }, t, dt) => {
      if (t < 0.02) player.roll(36);
      const wet = t > 5;
      player.wetness = wet ? 0.75 : 0.1;
      const u = wet ? t - 5 : t;
      const slip = u < 0.8 ? 0 : u < 3.6 ? Math.min(1, (u - 0.8) * 2.5) * (0.78 + 0.16 * Math.sin(u * 4.4) + 0.05 * Math.sin(u * 13)) : Math.max(0, 0.8 - (u - 3.6) * 3.5);
      player.slide(slip);
      player.drive(dt, 0.8, player.speed > 37 ? 0.4 : 0);
      if (cue(t, wet ? 5.85 : 0.85)) emit('drift:start', { vehicle: 0 });
      if (cue(t, wet ? 8.75 : 3.75)) {
        emit('drift:end', { vehicle: 0, distance: 120, duration: 2.8, maxAngle: 0.6, energy: 22, clean: true });
        emit('reward', { vehicle: 0, kind: 'drift', energy: 22, value: 120 });
      }
    },
  },
  boost: {
    seconds: 9,
    run: ({ player, emit, cue }, t, dt) => {
      if (t < 0.02) player.roll(46);
      player.boostLevel = t < 1 ? 0 : t < 2.4 ? 1 : t < 3.9 ? 2 : t < 5.8 ? 3 : 0;
      player.drive(dt, t < 7.2 ? 1 : 0);
      if (cue(t, 1)) emit('boost:start', { vehicle: 0, level: 1 });
      if (cue(t, 2.4)) emit('boost:level', { vehicle: 0, level: 2 });
      if (cue(t, 3.9)) emit('boost:level', { vehicle: 0, level: 3 });
      if (cue(t, 5.8)) emit('boost:end', { vehicle: 0 });
    },
  },
  impacts: {
    seconds: 13,
    run: ({ player, emit, cue }, t, dt) => {
      if (t < 0.02) player.roll(38);
      const point = player.position;
      if (cue(t, 1)) emit('collision', { vehicle: 0, other: null, kind: 'barrier', impact: 1.5, point, normal: FRONT });
      if (cue(t, 2.2)) emit('collision', { vehicle: 0, other: null, kind: 'barrier', impact: 5, point, normal: FRONT });
      if (cue(t, 3.6)) emit('collision', { vehicle: 0, other: 1, kind: 'vehicle', impact: 4, point, normal: FRONT });
      if (cue(t, 5)) { emit('collision', { vehicle: 0, other: null, kind: 'barrier', impact: 14, point, normal: FRONT }); player.speed *= 0.6; }
      player.scraping = t > 7 && t < 8.6 ? 0.9 : 0;
      player.surface = t > 9 && t < 9.7 ? 'shoulder' : t > 10 && t < 10.3 ? 'ramp' : t > 10.3 && t < 11.3 ? 'air' : 'asphalt';
      player.grounded = player.surface !== 'air';
      if (cue(t, 10.3)) emit('jump', { vehicle: 0 });
      if (cue(t, 11.3)) emit('land', { vehicle: 0, airTime: 1, distance: 45, impact: 7.5, clean: true });
      player.drive(dt, 0.7);
    },
  },
  /** The avalanche comes from far behind up to the bumper, a crash in between, and falls back. */
  avalanche: {
    seconds: 22,
    run: ({ player, frame, emit, cue }, t, dt) => {
      if (t < 0.02) player.roll(33);
      frame.avalanche = t < 2 || t > 19 ? null : t < 13 ? (t - 2) / 11.6 : Math.max(0.2, 0.95 - (t - 13) * 0.16);
      if (cue(t, 2)) emit('snow:avalanche', { phase: 'start', gap: 80, points: 0 });
      if (cue(t, 9.6)) emit('collision', { vehicle: 0, other: null, kind: 'barrier', impact: 9, point: player.position, normal: FRONT });
      if (cue(t, 19)) emit('snow:avalanche', { phase: 'escaped', gap: 14, points: 500 });
      player.drive(dt, player.speed > 35 ? 0.3 : 0.7);
    },
  },
  /** The voices of single places one after the other, the car stands: 8 s each. */
  places: {
    seconds: 72,
    run: ({ player, frame }, t, dt) => {
      frame.forest = frame.ocean = frame.wall = 0;
      const p = (frame.place ??= silentPlace());
      const part = Math.floor(t / 8);
      (['pines', 'cicadas', 'crickets', 'wind', 'river', 'bells', 'village'] as const).forEach((key, i) => { p[key] = part === i ? 1 : 0; });
      p.fall = part === 7 ? 0.9 : part === 8 ? 0.25 : 0;
      p.fallSize = part === 7 ? 1 : 0.1;
      p.fallNear = 0.8;
      player.drive(dt, 0);
    },
  },
  /** Everything a place can have at once, on the move: more than any plan should ask for. */
  crowded: {
    seconds: 20,
    rivals: 5,
    run: ({ player, rivals, frame }, t, dt) => {
      if (t < 0.02) {
        player.roll(40);
        rivals.forEach((r, i) => { r.roll(40); r.s = [12, 26, -9, 45, 70][i]; });
      }
      frame.forest = frame.ocean = 1;
      frame.place ??= { pines: 1, cicadas: 1, crickets: 1, wind: 1, river: 1, fall: 0.8, fallPan: 0.4, fallNear: 0.8, fallSize: 0.6, bells: 1, village: 1, lifePan: -0.5, boat: 1, pipe: 1 };
      player.drive(dt, 0.8, player.speed > 45 ? 0.3 : 0);
      rivals.forEach((r) => r.drive(dt, 0.8, r.speed > 45 ? 0.3 : 0));
    },
  },
  /** Past a tall waterfall on the left at 100 km/h. */
  waterfall: {
    seconds: 16,
    run: ({ player, frame }, t, dt) => {
      if (t < 0.02) player.roll(28);
      player.drive(dt, 0.35, player.speed > 28 ? 0.2 : 0);
      const ahead = 230 - player.s;
      const distance = Math.hypot(ahead, 22, 8);
      const p = (frame.place ??= silentPlace());
      p.fallSize = 0.9;
      p.fallPan = -22 / (distance + 6);
      p.fallNear = Math.exp(-distance / 45);
      p.fall = Math.max(0, 1 - distance / 390) * 0.92 * (27.6 / Math.max(27.6, distance)) ** 0.9;
      frame.forest = 0.8;
      frame.ocean = 0;
    },
  },
  /** Standing on the grid in the morning. */
  forest: {
    seconds: 16,
    run: ({ player, frame }, _t, dt) => {
      frame.forest = 1;
      frame.ocean = 0.25;
      player.drive(dt, 0);
    },
  },
  grid: {
    seconds: 12,
    rivals: 7,
    run: ({ player, rivals, frame, emit, cue }, t, dt) => {
      frame.forest = 1;
      if (t < 0.02) rivals.forEach((r, i) => { r.s = 8 - 8 * i; });
      for (const [at, value] of [[1, 3], [2, 2], [3, 1], [4, 0]] as const) if (cue(t, at)) emit('countdown', { value });
      if (cue(t, 4, 'start')) emit('race:start', { time: 0 });
      const go = t > 4;
      player.drive(dt, go ? 1 : t > 1.6 ? 0.5 + 0.3 * Math.sin(t * 5) : 0, 0, !go);
      rivals.forEach((r, i) => r.drive(dt, t > 4.05 + i * 0.03 ? 0.93 : t > 1.8 ? 0.45 + 0.35 * Math.sin(t * 4 + i) : 0, 0, t < 4.05 + i * 0.03));
    },
  },
  /** One rival overtaken, one that storms past, one left behind. */
  traffic: {
    seconds: 12,
    rivals: 3,
    run: ({ player, rivals, frame, emit, cue }, t, dt) => {
      frame.wall = 0.6;
      if (t < 0.02) {
        player.roll(50);
        rivals.forEach((r, i) => { r.roll([38, 66, 33][i]); r.s = [48, -64, 110][i]; });
      }
      player.drive(dt, 0.7, player.speed > 50 ? 0.12 : 0);
      rivals.forEach((r, i) => r.drive(dt, i === 1 ? 1 : 0.6, r.speed > [38, 67, 33][i] ? 0.25 : 0));
      if (cue(t, 3.9)) emit('reward', { vehicle: 0, kind: 'overtake', energy: 8, value: 1 });
    },
  },
  /** A stretch of the pass with a bit of everything. */
  lap: {
    seconds: 34,
    rivals: 5,
    run: ({ player, rivals, frame, emit, cue }, t, dt) => {
      if (t < 0.02) {
        player.roll(24);
        rivals.forEach((r, i) => { r.roll(24); r.s = [12, 26, -9, 45, 70][i]; });
      }
      const corner = (t > 9 && t < 12.4) || (t > 20 && t < 22.5);
      const drifting = (t > 9.6 && t < 12.4) || (t > 20.4 && t < 22.5);
      player.boostLevel = t > 14 && t < 15.3 ? 1 : t >= 15.3 && t < 17 ? 2 : 0;
      player.slide(drifting ? 0.75 + 0.15 * Math.sin(t * 5) : 0);
      player.drive(dt, corner ? 0.6 : 1, corner && player.speed > 32 ? 0.8 : 0);
      rivals.forEach((r, i) => r.drive(dt, corner ? 0.4 : 0.95 - 0.03 * i, corner && r.speed > 30 ? 0.7 : 0));
      const k = Math.min(1, Math.max(0, (t - 17) / 5));
      frame.forest = 0.9 - 0.75 * k;
      frame.ocean = 0.15 + 0.75 * k;
      frame.wall = t < 8 ? 0.45 : t < 13 ? 0.95 : 0.3;
      player.wetness = 0.55 - 0.4 * k;
      frame.train = t > 23 ? (frame.train ?? new Vector3()).set(190, -30, player.position.z - 120 + (t - 23) * 16) : null;
      if (cue(t, 0.3)) emit('zone', { id: 'a', name: { en: 'A', vi: 'A' } });
      if (cue(t, 7)) emit('reward', { vehicle: 0, kind: 'overtake', energy: 8, value: 1 });
      if (cue(t, 9.6)) emit('drift:start', { vehicle: 0 });
      if (cue(t, 12.4)) {
        emit('drift:end', { vehicle: 0, distance: 140, duration: 2.8, maxAngle: 0.6, energy: 25, clean: true });
        emit('reward', { vehicle: 0, kind: 'drift', energy: 25, value: 140 });
        emit('reward', { vehicle: 0, kind: 'cleanExit', energy: 10, value: 1 });
      }
      if (cue(t, 14)) emit('boost:start', { vehicle: 0, level: 1 });
      if (cue(t, 15.3)) emit('boost:level', { vehicle: 0, level: 2 });
      if (cue(t, 17)) emit('boost:end', { vehicle: 0 });
      if (cue(t, 18.5)) emit('checkpoint', { index: 1, total: 6, time: 33, delta: -0.4 });
      if (cue(t, 20.4)) emit('drift:start', { vehicle: 0 });
      if (cue(t, 22.5)) emit('drift:end', { vehicle: 0, distance: 90, duration: 2.1, maxAngle: 0.5, energy: 15, clean: false });
      if (cue(t, 21.2)) emit('collision', { vehicle: 0, other: 2, kind: 'vehicle', impact: 3, point: player.position, normal: FRONT });
      if (cue(t, 32)) emit('finish', { vehicle: 0, time: 80, position: 1 });
    },
  },
  finish: {
    seconds: 11,
    run: ({ player, audio, emit, cue }, t, dt) => {
      if (t < 0.02) player.roll(60);
      player.drive(dt, t < 2.5 ? 1 : 0, t > 3 ? 0.3 : 0);
      if (cue(t, 1.5)) emit('finish', { vehicle: 0, time: 80, position: 1 });
      if (cue(t, 7)) audio.stopRace();
    },
  },
  pause: {
    seconds: 7,
    run: ({ player, frame, audio, cue }, t, dt) => {
      if (t < 0.02) player.roll(48);
      frame.paused = t > 2 && t < 5;
      if (!frame.paused) player.drive(dt, 0.8);
      if (cue(t, 3.5)) audio.ui('move');
    },
  },
  tunnel: {
    seconds: 10,
    run: ({ player, frame }, t, dt) => {
      if (t < 0.02) player.roll(48);
      frame.tunnel = t > 2 && t < 6 ? 1 : 0;
      frame.wall = frame.tunnel ? 1 : 0.2;
      player.drive(dt, t < 5 ? 1 : 0);
    },
  },
  menu: {
    seconds: 24,
    begin: (audio) => audio.menuAmbience(true),
    run: ({ audio, cue }, t) => {
      if (cue(t, 5)) audio.ui('move');
      if (cue(t, 5.6)) audio.ui('move');
      if (cue(t, 6.4)) audio.ui('select');
      if (cue(t, 8)) audio.ui('back');
      if (cue(t, 11)) audio.ui('start');
      if (cue(t, 20)) audio.menuAmbience(false);
    },
  },
};
