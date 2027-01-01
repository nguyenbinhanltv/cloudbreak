import type { PerspectiveCamera, Vector3 } from 'three';
import type { GameEventMap, GameEventName, RewardKind, Settings, VehicleId, VehicleTelemetry } from '../core/types';
import { FEATURE_FLAGS } from '../features/flags';
import type { EngineKind } from './dsp/engineProfiles';
import type { SoundName } from './dsp/oneshots';
import { silentPlace, type PlaceControls } from './dsp/places';
import { Drums } from './Drums';
import { behindHill, EngineAudio, FADE, RivalVoices } from './EngineAudio';
import { Mixer } from './Mixer';
import { db, isAwake, isLive, Listener, loadWorklet, SynthNode } from './nodes';
import { RoadAudio } from './RoadAudio';
import { SoundBank } from './SoundBank';

/** Level of the drum while the avalanche is far, dB. It gets 4 dB louder on the way to the bumper. */
const DRUMS = -13;
/** Level of the grinding snow while the avalanche is far, dB. */
const CRUSH = -27;

export interface AudioFrame {
  camera: PerspectiveCamera;
  player: VehicleTelemetry;
  opponents: readonly VehicleTelemetry[];
  /** All 0..1. */
  ocean: number;
  forest: number;
  rain: number;
  tunnel: number;
  /** Nearest reflecting wall 0..1. */
  wall: number;
  /** Which side that wall is on, -1 left .. 1 right. Left, the usual mountain side, when missing. */
  wallSide?: number;
  /** What only this place sounds like. Nothing when missing. */
  place?: PlaceControls;
  /** The road passes above itself: a rival on another leg is behind the hill, however close he is. */
  stacked?: boolean;
  train: Vector3 | null;
  /** The avalanche of the snow mode behind the car, 0 far .. 1 at the bumper; null while there is none. */
  avalanche?: number | null;
  paused: boolean;
}

export interface AudioOptions {
  /** Used by the test bench to render the same graph offline. */
  context?: () => BaseAudioContext;
  /** Asked once, when the sound starts: true on a weak device, which then computes a third fewer samples. */
  light?: () => boolean;
}

type SnowEvent = { [N in GameEventName & `snow:${string}`]: { name: N; payload: GameEventMap[N] } }[GameEventName & `snow:${string}`];

/** The sounds that belong to one race and go away with it. */
interface Race {
  engine: EngineAudio;
  road: RoadAudio;
  rivals: RivalVoices | null;
}

const REWARDS: Record<RewardKind, SoundName> = {
  drift: 'drift', cleanExit: 'cleanExit', overtake: 'overtake', nearMiss: 'nearMiss', landing: 'landing', cleanLine: 'cleanLine', slipstream: 'cleanLine',
};
const GESTURES = ['pointerup', 'touchend', 'click'] as const;
type UiSound = 'move' | 'select' | 'back' | 'start';
const UI: Record<UiSound, { sound: SoundName; gain: number }> = {
  move: { sound: 'uiMove', gain: db(-8) }, select: { sound: 'uiSelect', gain: db(-4) }, back: { sound: 'uiBack', gain: db(-5) }, start: { sound: 'uiStart', gain: db(1) },
};
const PLACE = Object.keys(silentPlace()) as (keyof PlaceControls)[];
/** Those that say where and how instead of how loud, and those that rush past. */
const PLACE_MANNER: ReadonlySet<keyof PlaceControls> = new Set(['fallPan', 'fallNear', 'fallSize', 'lifePan']);
const PLACE_QUICK: ReadonlySet<keyof PlaceControls> = new Set(['fall', 'fallPan', 'fallNear']);
const NOWHERE = silentPlace();
/** Metres at which the train is first heard and announces itself. */
const TRAIN_RANGE = 520;
const HORN_RANGE = 330;
/** Milliseconds between the attempts to fetch the script of the synths. Every race starts a new round of them. */
const RETRIES = [1000, 3000, 9000];

/**
 * All sound of the game. Nothing here throws: without audio (blocked, unsupported, no worklet) every call is a no-op
 * or plays the part that does work.
 */
export class AudioManager {
  private ctx: BaseAudioContext | null = null;
  private starting: Promise<void> | null = null;
  private mixer: Mixer | null = null;
  private bank: SoundBank | null = null;
  private air: SynthNode<'vn-ambience'> | null = null;
  /** The script of the synths. Without it only the short sounds play. */
  private synths: 'missing' | 'coming' | 'ready' = 'missing';
  private attempts = 0;
  private race: Race | null = null;
  private readonly listener = new Listener();

  private volumes: Settings['volume'] = { master: 0.8, engine: 0.8, effects: 0.8, ambience: 0.8 };
  private engineKind: EngineKind = 'v8';
  private racing = false;
  private rivalCount = 0;
  private inMenu = false;
  private disposed = false;

  /** Timer that puts the context of a hidden page to sleep. */
  private sleep = 0;
  /** Audio time at the last frame, and when it last moved. */
  private clock = 0;
  private clockAt = 0;
  private paused = false;
  private airResting = true;
  private player: VehicleTelemetry | null = null;
  private rivals: readonly VehicleTelemetry[] = [];
  private stacked = false;
  /** 0..1: how much of the hill hides the car an event is about. */
  private hidden = 0;
  private cueFree = 0;
  /** The latest hits heard. Each side has its own, or a crash far ahead would swallow the player's. */
  private readonly lastHit = { mine: { at: -9, impact: 0 }, others: { at: -9, impact: 0 } };
  private lastStart = -9;
  private lastDrift = -9;
  private lastPlaceLost = -9;
  private wrongWay = false;
  private wrongWayNext = 0;
  private hornBlown = false;
  private calmAt = Infinity;
  private covered = false;
  /** The two layers of the avalanche, as long as it is under way. */
  private readonly roar = new Map<'rumble' | 'crush', { source: AudioBufferSourceNode; gain: GainNode; tone: BiquadFilterNode }>();
  private readonly drums = new Drums();

  constructor(private readonly options: AudioOptions = {}) {}

  // ---------------------------------------------------------------- life cycle

  /** Call from a user gesture. Safe to call again, for example on every key press until sound is running. */
  async unlock(): Promise<void> {
    if (this.disposed) return;
    this.starting ??= this.start();
    // Has to happen inside the gesture itself, before anything is awaited.
    this.wake();
    await this.starting;
  }

  /** Whether the browser still waits for a click or a key before it lets any sound out. */
  get muzzled(): boolean {
    return isLive(this.ctx) && this.ctx.state === 'suspended' && !document.hidden;
  }

  /** Browsers may refuse this until the visitor has clicked, and phones may stop a running context at any time. */
  private readonly wake = (): void => {
    const { ctx } = this;
    // Also when it says "running": a page that was hidden for a moment may still be on its way to sleep.
    if (isLive(ctx) && ctx.state !== 'closed' && !document.hidden) void ctx.resume().catch(() => undefined);
  };

  /**
   * A call, an alarm or a change of the loudspeaker can stop the clock while the page stays in view, and not every
   * browser admits it. Ask once a second to go on. A clock that never ran waits for the first click.
   */
  private watch(ctx: AudioContext): void {
    const now = performance.now();
    if (ctx.currentTime !== this.clock) {
      this.clock = ctx.currentTime;
      this.clockAt = now;
    } else if (this.clock > 0 && now - this.clockAt > 1000) {
      this.clockAt = now;
      if (ctx.state === 'running') void ctx.suspend().then(this.wake, () => undefined);
      else this.wake();
    }
  }

  private async start(): Promise<void> {
    try {
      this.ctx = this.options.context ? this.options.context() : createContext(this.options.light?.() ?? false);
    } catch (error) {
      console.info('[audio] not available:', error);
      return;
    }
    const { ctx } = this;
    if (isLive(ctx)) {
      document.addEventListener('visibilitychange', this.onVisibility);
      // The first touch counts as a gesture only when the finger is lifted, which may be long before the sounds are ready.
      for (const gesture of GESTURES) window.addEventListener(gesture, this.wake, { capture: true, passive: true });
    }
    const bank = (this.bank = new SoundBank(ctx));
    const mixer = (this.mixer = new Mixer(ctx, this.volumes));
    void bank.loaded.then(() => {
      const impulse = bank.get('tunnel');
      if (impulse && !this.disposed) mixer.setHall(impulse);
    });
    await this.fetchSynths();
  }

  /** Resolves after the first attempt; the others follow in the background. */
  private async fetchSynths(round = 0): Promise<void> {
    const { ctx, mixer } = this;
    // The worklet is missing on pages that are neither https nor localhost.
    if (!ctx?.audioWorklet || !mixer) return;
    this.synths = 'coming';
    const loaded = await loadWorklet(ctx, this.attempts++);
    if (this.disposed) return;
    if (!loaded) {
      if (round < RETRIES.length) setTimeout(() => void (this.disposed || this.fetchSynths(round + 1)), RETRIES[round]);
      else this.synths = 'missing';
      return;
    }
    this.synths = 'ready';
    mixer.useLimiter();
    this.air = new SynthNode(ctx, 'vn-ambience', [2]);
    this.air.connect(mixer.ambience.node);
    this.air.rest(true);
    // Catch up with what was asked for in the meantime.
    if (this.racing) this.openRace();
    this.placeAir();
  }

  /** A hidden page stops drawing, so its sounds stop too: fade first, then sleep. */
  private readonly onVisibility = (): void => this.listen();

  /** Something lies over the game although the page is in sight, or it is gone again. */
  cover(covered: boolean): void {
    this.covered = covered;
    this.listen();
  }

  private listen(): void {
    const { ctx, mixer } = this;
    if (!isLive(ctx) || !mixer) return;
    clearTimeout(this.sleep);
    if (document.hidden || this.covered) {
      mixer.close();
      mixer.setPresence(false);
      this.sleep = window.setTimeout(() => void ctx.suspend().catch(() => undefined), 150);
    } else {
      this.wake();
      mixer.setPresence(true);
    }
  }

  setVolumes(v: Settings['volume']): void {
    this.volumes = { ...v };
    this.mixer?.setVolumes(v);
  }

  /** Used by the test bench, which has no cars: the engine when startRace() does not name one. */
  setPlayerEngine(kind: EngineKind): void {
    this.engineKind = kind;
  }

  /** `engine` is the one in the player's car. */
  startRace(opponents: number, engine = this.engineKind): void {
    this.racing = true;
    this.engineKind = engine;
    this.rivalCount = opponents;
    this.closeRace();
    this.wrongWay = false;
    this.hornBlown = false;
    this.calmAt = Infinity;
    this.cueFree = 0;
    this.player = null;
    this.rivals = [];
    this.paused = false;
    this.openRace();
    if (this.synths === 'missing') void this.fetchSynths();
    this.mixer?.setCalm(false);
    this.placeAir();
  }

  /** As after the finish: the race goes on softly behind a page. */
  calmDown(): void {
    this.calmAt = 0;
  }

  stopRace(): void {
    this.racing = false;
    this.wrongWay = false;
    // The cars fade quickly by themselves; sea and forest hand over to the menu without a hole.
    this.mixer?.close(0.25);
    this.closeRace();
    this.player = null;
    this.rivals = [];
    this.placeAir();
  }

  private openRace(): void {
    const { ctx, mixer } = this;
    if (!ctx || !mixer || this.synths !== 'ready') return;
    this.race = {
      engine: new EngineAudio(ctx, mixer.engine.node, this.engineKind),
      road: new RoadAudio(ctx, mixer.road.node, mixer.burner),
      rivals: this.rivalCount > 0 ? new RivalVoices(ctx, mixer.engine.node, this.rivalCount) : null,
    };
  }

  private hushAvalanche(): void {
    const { roar, ctx } = this;
    if (!ctx) return;
    for (const { source, gain } of roar.values()) {
      gain.gain.setTargetAtTime(0, ctx.currentTime, 0.35);
      source.onended = () => gain.disconnect();
      source.stop(ctx.currentTime + 2);
    }
    roar.clear();
  }

  /** It is heard before it is seen: dull from afar, with all its hiss at the bumper. */
  private updateAvalanche(near: number | null): void {
    const { ctx, mixer, bank } = this;
    if (near === null || !ctx || !mixer || !bank) {
      this.hushAvalanche();
      this.drums.due(0, null);
      return;
    }
    const now = ctx.currentTime;
    // The push is felt from afar; the grinding is all that a small speaker has of it, and tells how near it is.
    const layers = [['rumble', -19 + 12 * near, 220 + 2400 * near * near], ['crush', CRUSH + 26 * near, 1400 + 6000 * near]] as const;
    for (const [name, level, hz] of layers) {
      let layer = this.roar.get(name);
      if (!layer) {
        const gain = ctx.createGain();
        gain.gain.value = 0;
        const tone = ctx.createBiquadFilter();
        tone.type = 'lowpass';
        tone.Q.value = 0.4;
        tone.frequency.value = 200;
        const source = bank.loop(name, tone);
        if (!source) continue;
        tone.connect(gain).connect(mixer.hits);
        this.roar.set(name, layer = { source, gain, tone });
      }
      layer.gain.gain.setTargetAtTime(db(level), now, 0.12);
      layer.tone.frequency.setTargetAtTime(hz, now, 0.12);
    }
    for (const { sound, level, rate, in: delay } of this.drums.due(now, near)) bank.play(sound, mixer.cues, { gain: db(DRUMS + 4 * near + level), delay, rate });
  }

  private closeRace(): void {
    this.hushAvalanche();
    this.race?.engine.end();
    this.race?.road.end();
    this.race?.rivals?.end();
    this.race = null;
  }

  menuAmbience(on: boolean): void {
    this.inMenu = on;
    this.placeAir();
  }

  /** Sends the ambience to the race, to the menu, or lets it rest. */
  private placeAir(): void {
    const { mixer, air } = this;
    if (!mixer || !air) return;
    const place = this.racing ? 'race' : this.inMenu ? 'menu' : 'off';
    mixer.setAir(place);
    if (place === 'menu') {
      air.p.sea.to(0.3, 0.2);
      air.p.forest.to(0.8, 0.2);
      air.p.breeze.to(0.55, 0.2);
      air.p.rain.to(0, 0.2);
      air.p.train.to(0, 0.2);
      for (const key of PLACE) air.p[key].to(NOWHERE[key], 0.2);
    }
    this.restAir(place === 'off' || (place === 'race' && this.paused));
  }

  private restAir(resting: boolean): void {
    if (resting === this.airResting) return;
    this.airResting = resting;
    this.air?.rest(resting, resting ? 2 * FADE : 0);
  }

  /** Fades out and frees everything. The object cannot be used again. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.racing = false;
    clearTimeout(this.sleep);
    if (isLive(this.ctx)) {
      document.removeEventListener('visibilitychange', this.onVisibility);
      for (const gesture of GESTURES) window.removeEventListener(gesture, this.wake, { capture: true });
    }
    this.closeRace();
    this.air?.end(0.2);
    this.mixer?.dispose();
    const { ctx, bank } = this;
    setTimeout(() => {
      bank?.dispose();
      if (isLive(ctx) && ctx.state !== 'closed') void ctx.close().catch(() => undefined);
    }, 260);
    this.mixer = null;
    this.bank = null;
    this.air = null;
  }

  // ---------------------------------------------------------------- every frame

  update(dt: number, frame: AudioFrame): void {
    this.player = frame.player;
    this.rivals = frame.opponents;
    this.stacked = frame.stacked ?? false;
    const { ctx, mixer, race, air, listener } = this;
    if (!ctx || !mixer || !this.racing) return;
    if (isLive(ctx)) this.watch(ctx);
    if (!isAwake(ctx)) return;

    if (frame.paused !== this.paused) {
      this.paused = frame.paused;
      race?.engine.rest(frame.paused);
      race?.road.rest(frame.paused);
      race?.rivals?.rest(frame.paused);
      this.restAir(frame.paused);
      if (frame.paused) {
        mixer.close();
        this.hushAvalanche();
      }
    }
    if (frame.paused) return;
    mixer.keepOpen();

    const { player } = frame;
    listener.update(frame.camera);
    race?.engine.update(dt, player, listener);
    race?.road.update(player, listener);
    race?.rivals?.update(dt, frame.opponents, listener, frame.stacked ? player.s : null);

    // Rock is never flat: the echo flutters as its faces and gaps rush by.
    const s = player.s;
    const face = 0.8 + 0.12 * Math.sin(s * 0.71) + 0.08 * Math.sin(s * 1.63 + 1.3);
    mixer.setWall(frame.wall * face, frame.wallSide ?? -0.65);
    mixer.setTunnel(frame.tunnel);
    this.updateAvalanche(frame.avalanche ?? null);

    // A hard-working engine right in front of the ears hides the birds; the ear gets them back when it rests.
    const busy = Math.min(1, player.throttle * (0.35 + 0.65 * player.rpm) + 0.5 * Math.min(1, player.speed / 60));
    const outside = 1 - 0.85 * frame.tunnel;
    if (air) {
      const hush = outside * (1 - 0.35 * busy);
      air.p.sea.to(frame.ocean * hush, 0.2);
      air.p.forest.to(frame.forest * hush, 0.2);
      air.p.rain.to(frame.rain * outside, 0.2);
      air.p.breeze.to((0.35 + 0.25 * frame.ocean + 0.2 * frame.forest) * hush, 0.2);
      const { place = NOWHERE } = frame;
      for (const key of PLACE) air.p[key].to(PLACE_MANNER.has(key) ? place[key] : place[key] * hush, PLACE_QUICK.has(key) ? 0.05 : 0.2);
      this.updateTrain(frame.train, air);
    }

    if (ctx.currentTime > this.calmAt) {
      this.calmAt = Infinity;
      mixer.setCalm(true);
    }
    if (this.wrongWay && ctx.currentTime >= this.wrongWayNext) {
      this.wrongWayNext = ctx.currentTime + 2.6;
      this.cue('wrongWay', -9, 3);
    }
  }

  private updateTrain(train: Vector3 | null, air: SynthNode<'vn-ambience'>): void {
    if (!train) {
      air.p.train.to(0, 0.4);
      return;
    }
    const distance = this.listener.distanceTo(train);
    const pan = this.listener.panOf(train);
    air.p.train.to(distance < TRAIN_RANGE ? Math.min(1, 70 / Math.max(70, distance)) * Math.min(1, (TRAIN_RANGE - distance) / 120) : 0, 0.3);
    air.p.trainPan.to(pan, 0.2);
    if (!this.hornBlown && distance < HORN_RANGE) {
      this.hornBlown = true;
      // The sound needs its time across the ravine.
      this.bank?.play('horn', this.mixer!.hits, { gain: db(-13), pan: pan * 0.8, delay: distance / 343, lowpass: 2600 });
      this.mixer!.engine.dip(3.5, 2.4, 0.5);
    }
  }

  // ---------------------------------------------------------------- events

  /** A musical sign. Signs that arrive together line up one after the other instead of piling up. */
  private cue(sound: SoundName, decibels: number, duck = 2.5, hold = 0.35, rate = 1): void {
    const { ctx, mixer, bank } = this;
    if (!ctx || !mixer || !bank) return;
    const now = ctx.currentTime;
    const at = Math.max(now, this.cueFree);
    // More than three waiting would trail behind the action.
    if (at - now > 0.6) return;
    this.cueFree = at + 0.2;
    bank.play(sound, mixer.cues, { gain: db(decibels), delay: at - now, signal: true, rate });
    mixer.engine.dip(duck, at - now + hold);
    mixer.road.dip(duck * 1.3, at - now + hold);
  }

  /** A sound at a place in the world. False when that is out of earshot. */
  private hit(sound: SoundName, decibels: number, point: Vector3 | null, rate = 1): boolean {
    const { mixer, bank, listener } = this;
    if (!mixer || !bank) return false;
    let gain = db(decibels);
    let pan = 0;
    let lowpass: number | undefined;
    if (point) {
      const distance = listener.distanceTo(point);
      if (distance > 160) return false;
      gain *= Math.min(1, 8 / Math.max(1, distance));
      pan = listener.panOf(point);
      if (distance > 15) lowpass = 1200 + 12000 * Math.exp(-distance / 45);
      if (this.hidden > 0) {
        gain *= 1 - 0.75 * this.hidden;
        lowpass = (lowpass ?? 13000) * (1 - 0.8 * this.hidden);
      }
    }
    bank.play(sound, mixer.hits, { gain, pan, rate: rate * (0.96 + 0.08 * Math.random()), lowpass });
    return true;
  }

  /** Where the nearest rival is, if one is near. */
  private beside(): Vector3 | null {
    let best: Vector3 | null = null;
    let least = 15;
    for (const { position } of this.rivals) {
      const far = this.player ? position.distanceTo(this.player.position) : least;
      if (far >= least) continue;
      best = position;
      least = far;
    }
    return best;
  }

  private rival(id: VehicleId): VehicleTelemetry | null {
    for (const car of this.rivals) if (car.id === id) return car;
    return null;
  }

  onEvent<K extends GameEventName>(name: K, payload: GameEventMap[K]): void {
    if (!this.ctx || !this.mixer || !this.racing || this.paused) return;
    const now = this.ctx.currentTime;
    const { mixer } = this;
    const vehicle = 'vehicle' in payload ? payload.vehicle : null;
    const mine = vehicle !== null && this.player !== null && vehicle === this.player.id;
    // Where it happens: right here for the player, at the car for everyone else.
    const rival = mine || vehicle === null ? null : this.rival(vehicle);
    const place = rival?.position ?? null;
    if (vehicle !== null && !mine && !place) return;
    this.hidden = this.stacked && rival && this.player ? behindHill(Math.abs(rival.s - this.player.s), this.listener.distanceTo(rival.position)) : 0;

    switch (name) {
      case 'countdown':
        if ((payload as GameEventMap['countdown']).value > 0) this.cue('count', -4, 3, 0.25);
        else this.signalStart(now);
        break;
      case 'race:start':
        this.signalStart(now);
        break;
      case 'checkpoint': {
        const { delta } = payload as GameEventMap['checkpoint'];
        // Never behind a row of rewards, or lost because of them.
        this.cueFree = 0;
        this.cue(delta !== null && delta < 0 ? 'checkpointFast' : 'checkpoint', -5, 5, 0.55);
        break;
      }
      case 'zone':
      case 'rain':
        this.cue('zone', -11, 1.5, 0.5);
        break;
      case 'position': {
        const { position, previous } = payload as GameEventMap['position'];
        if (position > previous && now - this.lastPlaceLost > 1.5) {
          this.lastPlaceLost = now;
          this.cue('placeLost', -10, 1.5);
        }
        break;
      }
      case 'wrongWay':
        this.wrongWay = (payload as GameEventMap['wrongWay']).active;
        this.wrongWayNext = now;
        break;
      case 'finish':
        if (mine) {
          this.cueFree = 0;
          this.wrongWay = false;
          // The car still storms past the camera under the sting, then the race makes room for the results.
          this.calmAt = now + 2.4;
          this.cue((payload as GameEventMap['finish']).position === 1 ? 'win' : 'finish', -2, 5, 1.8);
        }
        break;
      case 'drift:start':
        if (mine && now - this.lastDrift > 0.5) this.hit('driftStart', -14, null);
        if (mine) this.lastDrift = now;
        break;
      case 'drift:end': {
        const { distance } = payload as GameEventMap['drift:end'];
        if (mine && distance > 8) this.hit('driftRelease', -15 + Math.min(5, distance / 25), null, 0.95 + Math.min(0.2, distance / 500));
        break;
      }
      case 'boost:start': {
        const { level } = payload as GameEventMap['boost:start'];
        if (mine) {
          this.hit('ignite', -7 + level, null, 0.94 + 0.06 * level);
          mixer.engine.dip(3, 0.16, 0.2);
          mixer.road.dip(4, 0.4, 0.4);
        } else this.hit('ignite', -9, place);
        break;
      }
      case 'boost:level':
        // Level 3 answers level 2 a fourth higher.
        if (mine) {
          const { level } = payload as GameEventMap['boost:level'];
          this.hit('surge', -9 + level, null, level >= 3 ? 1.335 : 1);
          mixer.road.dip(3, 0.3, 0.3);
          if (level >= 3 && FEATURE_FLAGS.F14_LIMIT_BREAK) this.hit('limitBreak', -4, null);
        } else if (FEATURE_FLAGS.F14_LIMIT_BREAK && (payload as GameEventMap['boost:level']).level >= 3) this.hit('limitBreak', -7, place);
        break;
      case 'boost:end':
        this.hit('boostEnd', mine ? -13 : -17, place);
        break;
      case 'reward':
        if (mine) {
          const { kind } = payload as GameEventMap['reward'];
          this.cue(REWARDS[kind], kind === 'cleanLine' || kind === 'slipstream' ? -11 : -8, 3, 0.3);
          // From the side on which the other car is.
          if (kind === 'nearMiss' || kind === 'overtake' || kind === 'slipstream') this.hit('pass', -10, FEATURE_FLAGS.F20_NEAR_MISS && kind !== 'slipstream' ? this.beside() : null);
        }
        break;
      case 'collision':
        this.collide(payload as GameEventMap['collision'], mine, now);
        break;
      case 'jump':
        if (mine) this.hit('pass', -15, null, 0.8);
        break;
      case 'land': {
        const { impact, clean } = payload as GameEventMap['land'];
        const hard = !clean || impact > 6;
        this.hit(hard ? 'landHard' : 'landSoft', Math.min(0, (hard ? -9 : -8) + impact * 0.9) - (mine ? 0 : 5), place, 1.08 - Math.min(0.16, impact * 0.014));
        if (mine) mixer.engine.dip(3, 0.12, 0.15);
        if (FEATURE_FLAGS.F18_SKID_PLATE && impact > 5) this.hit('skid', -17 + Math.min(6, impact * 0.5), place);
        break;
      }
      case 'moment': {
        const { kind, force } = payload as GameEventMap['moment'];
        if (kind === 'paper') this.hit('paper', -12 + 3 * force, null);
        else this.hit('tear', -14 + 7 * force, mine ? null : place, 0.9 + 0.2 * force);
        break;
      }
      case 'gear': {
        const { up } = payload as GameEventMap['gear'];
        if (mine) {
          this.race?.engine.shift(up, this.player!.throttle);
          this.hit('shift', up ? -13 : -16, null, up ? 1 : 0.86);
        } else if (up) this.race?.rivals?.shift(vehicle!);
        break;
      }
      case 'respawn':
        if (mine) this.hit('respawn', -13, null);
        break;
      default:
        this.snow({ name, payload } as SnowEvent);
    }
  }

  /** What happens in the snow mode, always to the player. */
  private snow({ name, payload: e }: SnowEvent): void {
    const { mixer } = this;
    switch (name) {
      case 'snow:pile':
        this.hit('heap', -7, null);
        if (e.kind === 'rock') this.hit(Math.random() < 0.5 ? 'hitA' : 'hitB', -5, null, 0.9);
        else if (e.kind === 'ice') this.hit('ice', -8, null);
        else if (e.kind === 'boost') this.hit('ember', -9, null);
        // Every step of the multiplier is heard: a little higher each time.
        else this.cue(e.kind === 'gold' ? 'treasure' : 'gift', e.kind === 'gold' ? -5 : -8, 2.5, 0.3, 1 + 0.06 * (e.multiplier - 1));
        break;
      case 'snow:gift':
        if (e.phase === 'near') break;
        this.hit('heap', -7, null);
        this.cue('treasure', -6, 2.5, 0.3, 1.12);
        break;
      case 'snow:task':
        this.cue('escaped', -7, 3, 0.5, 1.12);
        break;
      case 'snow:man':
        if (e.phase === 'worn') {
          this.hit('plop', -5, null);
          break;
        }
        this.hit('heap', -3, null, 0.8);
        this.cue('gift', -7, 2.5, 0.3, 0.84);
        break;
      case 'snow:trail':
        if (e.found) this.cue('trail', -6, 3, 0.6);
        break;
      case 'snow:dig':
        this.hit('heap', e.phase === 'free' ? -4 : -9, null, e.phase === 'free' ? 0.8 : 1.15 + 0.25 * Math.random());
        break;
      case 'snow:omen':
        if (e.phase === 'birds') this.hit('birds', -5, null);
        else {
          this.hit('omen', -3, null);
          mixer!.engine.dip(4, 0.7, 0.5);
        }
        break;
      case 'snow:avalanche':
        if (e.phase === 'start') {
          this.hit('avalanche', -1, null);
          mixer!.engine.dip(6, 0.9, 0.6);
        } else if (e.phase === 'buried') {
          this.hit('buried', 0, null);
          mixer!.engine.dip(14, 1.3, 0.4);
          mixer!.road.dip(14, 1.3, 0.4);
        } else {
          this.cue('escaped', -4, 4, 0.8);
          this.hit('drum', -4, null, 0.86);
        }
        break;
      case 'snow:slide':
        if (e.phase === 'loose') this.hit('slide', e.early ? -3 : -8, null, (e.early ? 0.75 : 0.9) + 0.2 * Math.random());
        else if (e.phase === 'hit') this.hit('heap', -3, null, 0.7);
        else this.cue('nearMiss', -10);
        break;
      case 'snow:bird':
        if (e.phase === 'rises') this.hit('wings', -4, null);
        // Each one a little higher than the last.
        else if (e.phase === 'feather') this.hit('feather', -9, null, 1 + 0.045 * (e.caught - 1));
        else if (e.phase === 'followed') this.cue('trail', -7, 3, 0.6, 1.12);
        break;
      case 'snow:dragon':
        if (e.phase === 'swims') this.hit('delve', -6, null);
        else if (e.phase === 'leaps') {
          this.hit('roar', -3, null);
          mixer!.engine.dip(6, 1.4, 0.7);
        } else if (e.phase === 'gate') {
          this.hit('pass', -3, null, 0.7);
          this.cue('escaped', -5, 3, 0.6, 0.84);
        } else if (e.phase === 'leaves') {
          this.hit('roar', -5, null, 1.12);
          mixer!.engine.dip(4, 1, 0.7);
        } else if (e.phase === 'scale') this.cue('scale', -4, 4, 0.8);
        break;
      case 'snow:saola':
        if (e.phase === 'met') {
          this.cueFree = 0;
          this.cue('saola', -3, 7, 2.6);
        } else this.cue('zone', -12, 1.5, 0.5);
        break;
    }
  }

  private signalStart(now: number): void {
    // Countdown zero and the start of the race are the same moment.
    if (now - this.lastStart < 1.5) return;
    this.lastStart = now;
    this.cueFree = 0;
    this.cue('go', -1, 4, 0.5);
  }

  private collide(e: GameEventMap['collision'], mine: boolean, now: number): void {
    // A car dragged along a wall reports many small hits: only let a clearly harder one through right away.
    const last = mine ? this.lastHit.mine : this.lastHit.others;
    if (now - last.at < 0.11 && e.impact < last.impact * 1.6) return;
    const second = Math.random() < 0.5;
    const level = Math.min(0, -19 + 20 * Math.log10(1 + e.impact * 0.75)) - (mine ? 0 : 3);
    const sound: SoundName = e.impact > 9 ? (second ? 'wreckB' : 'wreckA')
      : e.kind === 'vehicle' ? (second ? 'carB' : 'carA')
        : e.impact > 2.8 ? (second ? 'hitB' : 'hitA') : second ? 'tapB' : 'tapA';
    if (!this.hit(sound, level, e.point, 1.1 - Math.min(0.2, e.impact * 0.015))) return;
    last.at = now;
    last.impact = e.impact;
    if (mine && e.impact > 2.8) {
      this.mixer!.engine.dip(Math.min(8, 1.5 + e.impact * 0.45), 0.16, 0.22);
      this.mixer!.road.dip(Math.min(8, 1.5 + e.impact * 0.45), 0.16, 0.22);
    }
  }

  // ---------------------------------------------------------------- interface

  ui(kind: UiSound): void {
    if (this.mixer) this.bank?.play(UI[kind].sound, this.mixer.ui, { gain: UI[kind].gain });
  }
}

/** Hertz on a weak device. Hardly anything in this game sounds above 14 kHz, and a phone would not let it be heard. */
const LIGHT_RATE = 32000;

/** Default rate of the device, except on studio interfaces that would double or quadruple the work for nothing. */
function createContext(light: boolean): AudioContext {
  // Phones get a longer buffer: a few hundredths of a second later is less of a fault than a crackle.
  const latencyHint = matchMedia('(pointer: coarse)').matches ? 'balanced' : 'interactive';
  if (light) {
    try {
      return new AudioContext({ latencyHint, sampleRate: LIGHT_RATE });
    } catch {
      // A browser that insists on the rate of the device: more work is better than no sound.
    }
  }
  const ctx = new AudioContext({ latencyHint });
  if (ctx.sampleRate <= 50000) return ctx;
  void ctx.close();
  return new AudioContext({ latencyHint, sampleRate: 48000 });
}
