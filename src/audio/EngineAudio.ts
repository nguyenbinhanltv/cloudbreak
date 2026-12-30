import type { VehicleId, VehicleTelemetry } from '../core/types';
import { smoothstep } from './dsp/core';
import { ENGINE_KINDS, type EngineKind } from './dsp/engineProfiles';
import { db, Doppler, gainNode, type Listener, Smooth, SynthNode } from './nodes';

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

/** Seconds between the start of a fade-out and the moment a synth may stop. */
export const FADE = 0.4;
/** Seconds of ignition cut on an upshift. */
const SHIFT_CUT = 0.068;
/** Distance of the chase camera; the mix is balanced for it. */
const HOME = 6.4;

/** The player's engine: one full synth, driven by telemetry and by the gear events. */
export class EngineAudio {
  private readonly synth: SynthNode<'vn-engine'>;
  private readonly doppler = new Doppler();
  private readonly level: Smooth;
  private readonly pan: Smooth;
  private lastRpm = 0;
  private quietUntil = 0;

  constructor(private readonly ctx: BaseAudioContext, target: AudioNode, engine: EngineKind) {
    const out = gainNode(ctx, 0, target);
    const panner = ctx.createStereoPanner();
    this.level = new Smooth(ctx, out.gain);
    this.pan = new Smooth(ctx, panner.pan);
    this.synth = new SynthNode(ctx, 'vn-engine', [2], { engine });
    this.synth.connect(panner);
    panner.connect(out);
  }

  update(dt: number, car: VehicleTelemetry, listener: Listener): void {
    const { p } = this.synth;
    p.rpm.to(clamp01(car.rpm), 0.016);
    p.throttle.to(clamp01(car.throttle), 0.012);
    p.gear.to(car.gear, 0.001);
    p.speed.to(car.speed, 0.04);
    p.boost.to(car.boostLevel, 0.08);
    // Nearly constant behind the car, but the cameras of the intro and the finish see it come and go.
    const distance = listener.distanceTo(car.position);
    p.doppler.to(this.doppler.step(distance, dt), 0.04);
    // Respawn and the cut to the results jump in time: a blink of silence instead of an engine that zips up or down.
    const now = this.ctx.currentTime;
    if (Math.abs(car.rpm - this.lastRpm) > 0.24) this.quietUntil = now + 0.07;
    this.lastRpm = car.rpm;
    if (now < this.quietUntil) this.level.to(0, 0.008);
    else this.level.to(Math.min(1.15, HOME / Math.max(4, distance)), 0.1);
    this.pan.to(0.8 * listener.panOf(car.position), 0.06);
  }

  shift(up: boolean, throttle: number): void {
    const now = this.ctx.currentTime;
    if (up) {
      if (throttle < 0.3) return;
      const cut = this.synth.p.cut.param;
      cut.cancelScheduledValues(now);
      cut.setValueAtTime(1, now);
      cut.setValueAtTime(0, now + SHIFT_CUT);
    } else {
      const blip = this.synth.p.blip.param;
      blip.cancelScheduledValues(now);
      blip.setTargetAtTime(0.75, now, 0.012);
      blip.setTargetAtTime(0, now + 0.085, 0.03);
    }
  }

  rest(resting: boolean): void {
    this.synth.rest(resting, resting ? FADE : 0);
  }

  end(): void {
    this.level.to(0, 0.04);
    this.synth.end(FADE);
  }
}

const VOICES = 4;
const RANGE = 170;
/** Metres of road beyond the straight distance to a rival: on the same leg, and surely on another one. */
const SAME_LEG = 60;
const OTHER_LEG = 220;

/** 0..1: how much of the hill lies between two places of a road that passes above itself. */
export const behindHill = (metresOfRoad: number, distance: number): number => smoothstep(SAME_LEG, OTHER_LEG, metresOfRoad - distance);

/** Rivals at the same distance stay clearly below the player's own engine. */
const RIVAL_LEVEL = db(-8);

/** One rival engine with its place in the stereo picture. */
class RivalVoice {
  car: VehicleId | null = null;
  /** Audio time from which the voice is silent and may move to another car. */
  freeAt = 0;
  private readonly synth: SynthNode<'vn-rival'>;
  private readonly doppler = new Doppler();
  private readonly dull: Smooth;
  private readonly pan: Smooth;
  private readonly level: Smooth;

  constructor(private readonly ctx: BaseAudioContext, target: AudioNode, seed: number) {
    this.synth = new SynthNode(ctx, 'vn-rival', [1], { seed });
    const air = ctx.createBiquadFilter();
    air.type = 'lowpass';
    air.Q.value = 0.4;
    air.frequency.value = 9000;
    const panner = ctx.createStereoPanner();
    const out = gainNode(ctx, 0, target);
    this.synth.connect(air);
    air.connect(panner).connect(out);
    this.dull = new Smooth(ctx, air.frequency);
    this.pan = new Smooth(ctx, panner.pan);
    this.level = new Smooth(ctx, out.gain);
  }

  take(car: VehicleTelemetry): void {
    this.car = car.id;
    this.synth.p.kind.set(ENGINE_KINDS.indexOf(car.spec.voice));
    this.doppler.reset();
  }

  release(): void {
    this.car = null;
    this.level.to(0, 0.05);
    this.freeAt = this.ctx.currentTime + 0.3;
  }

  /** `hidden` 0..1: how much of the hill is between the ears and the car. */
  follow(dt: number, car: VehicleTelemetry, listener: Listener, hidden: number): void {
    const distance = listener.distanceTo(car.position);
    const { p } = this.synth;
    p.rpm.to(clamp01(car.rpm), 0.02);
    p.throttle.to(clamp01(car.throttle), 0.02);
    p.doppler.to(this.doppler.step(distance, dt), 0.04);
    p.air.to(clamp01((car.speed / 75) ** 2), 0.08);
    const edge = clamp01((RANGE - distance) / 60);
    this.level.to((HOME / Math.max(HOME, distance)) ** 1.12 * edge * RIVAL_LEVEL * (1 - 0.7 * hidden), 0.05);
    // Air swallows the top end, and so does the back of the head.
    this.dull.to((900 + 13000 * Math.exp(-distance / 42) * (1 - 0.92 * hidden)) * (1 - 0.5 * listener.behind(car.position)), 0.08);
    this.pan.to(listener.panOf(car.position), 0.05);
  }

  shift(): void {
    const now = this.ctx.currentTime;
    const cut = this.synth.p.cut.param;
    cut.cancelScheduledValues(now);
    cut.setValueAtTime(1, now);
    cut.setValueAtTime(0, now + SHIFT_CUT);
  }

  rest(resting: boolean): void {
    this.synth.rest(resting, resting ? FADE : 0);
  }

  end(): void {
    this.level.to(0, 0.04);
    this.synth.end(FADE);
  }
}

/** Gives the few engine voices to the nearest rivals. */
export class RivalVoices {
  private readonly voices: readonly RivalVoice[];
  private readonly distance = new Float64Array(32);
  private readonly wanted = new Uint8Array(32);
  private readonly hidden = new Float64Array(32);

  constructor(private readonly ctx: BaseAudioContext, target: AudioNode, rivals: number) {
    this.voices = Array.from({ length: Math.min(VOICES, rivals) }, (_, i) => new RivalVoice(ctx, target, 31 + i * 7));
  }

  /** `station` of the player on a road that passes above itself; null when every rival nearby is on the same stretch. */
  update(dt: number, cars: readonly VehicleTelemetry[], listener: Listener, station: number | null = null): void {
    const { voices, distance, wanted, hidden } = this;
    const count = Math.min(cars.length, distance.length);
    for (let i = 0; i < count; i++) {
      const d = listener.distanceTo(cars[i].position);
      // Cars that already have a voice keep it until another one is clearly closer.
      distance[i] = this.voiceOf(cars[i].id) ? d * 0.8 : d;
      hidden[i] = station === null ? 0 : behindHill(Math.abs(cars[i].s - station), d);
      // Those who race on the same stretch come first.
      if (hidden[i] > 0) distance[i] *= 1 + hidden[i];
      wanted[i] = 0;
    }
    for (let k = 0; k < voices.length; k++) {
      let best = -1;
      for (let i = 0; i < count; i++) if (!wanted[i] && distance[i] < RANGE && (best < 0 || distance[i] < distance[best])) best = i;
      if (best >= 0) wanted[best] = 1;
    }
    for (const voice of voices) {
      if (voice.car === null) continue;
      let keep = false;
      for (let i = 0; i < count; i++) if (cars[i].id === voice.car && wanted[i]) keep = true;
      if (!keep) voice.release();
    }
    for (let i = 0; i < count; i++) {
      if (!wanted[i]) continue;
      const car = cars[i];
      let voice = this.voiceOf(car.id);
      if (!voice) {
        for (const v of voices) if (v.car === null && v.freeAt <= this.ctx.currentTime) { voice = v; break; }
        voice?.take(car);
      }
      voice?.follow(dt, car, listener, hidden[i]);
    }
  }

  shift(id: VehicleId): void {
    this.voiceOf(id)?.shift();
  }

  rest(resting: boolean): void {
    for (const voice of this.voices) voice.rest(resting);
  }

  end(): void {
    for (const voice of this.voices) voice.end();
  }

  private voiceOf(id: VehicleId): RivalVoice | undefined {
    for (const voice of this.voices) if (voice.car === id) return voice;
    return undefined;
  }
}
