import type { Settings } from '../core/types';
import { gainNode, Smooth, SynthNode, db } from './nodes';

type Volumes = Settings['volume'];

/** Slider position to gain. The mix is balanced for every slider at 0.8; the rest of the way is reserve. */
const loudness = (v: number): number => (Math.max(0, Math.min(1, v)) / 0.8) ** 2;

/** Level of each group when all sliders sit at their reference. */
const TRIM = { engine: db(5), road: db(1), burner: db(-0.5), hits: db(-1), cues: db(-1), ui: db(-6), ambience: db(-2) };

/** A gain that dips for important sounds and comes back by itself. A deeper dip wins over a shallower one. */
class Duck {
  readonly node: GainNode;
  private level = 1;
  private depth = 0;
  private until = 0;

  constructor(private readonly ctx: BaseAudioContext, target: AudioNode) {
    this.node = gainNode(ctx, 1, target);
  }

  dip(decibels: number, hold: number, release = 0.18): void {
    const now = this.ctx.currentTime;
    if (now < this.until && decibels < this.depth) return;
    this.depth = decibels;
    this.until = now + hold;
    const { gain } = this.node;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(this.level * db(-decibels), now, 0.02);
    gain.setTargetAtTime(this.level, now + hold, release);
  }

  /** Level between the dips. */
  settle(level: number, glide: number): void {
    this.level = level;
    const now = this.ctx.currentTime;
    const { gain } = this.node;
    const dipping = now < this.until;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(dipping ? level * db(-this.depth) : level, now, glide);
    if (dipping) gain.setTargetAtTime(level, this.until, glide);
  }
}

/**
 * The console: groups with their volumes, ducking, the echo of the rock wall, the tunnel, and the master.
 *
 *   engine ┐
 *   road   ├─ volume ─┬──────────────── world gate ─ master volume ─ limiter ─ out
 *   burner │          ├─ wall echo ────┤               │
 *   hits   ┘          └─ tunnel hall ──┤               │
 *   cues ───── volume ─────────────────┤               │
 *   ambience ─ volume ── (in a race) ──┘               │
 *                     └─ (in the menu) ────────────────┤
 *   ui ─────── volume ─────────────────────────────────┘
 */
export class Mixer {
  readonly engine: Duck;
  readonly road: Duck;
  readonly burner: GainNode;
  readonly hits: GainNode;
  readonly cues: GainNode;
  readonly ui: GainNode;
  readonly ambience: Duck;

  private readonly volume: Record<'master' | 'engine' | 'road' | 'loud' | 'cues' | 'ui' | 'ambience', Smooth>;
  private readonly world: GainNode;
  private readonly raceAir: Smooth;
  private readonly menuAir: Smooth;
  private readonly wall: Smooth;
  private readonly near: Smooth;
  private readonly far: Smooth;
  private readonly wallPan: Smooth;
  private readonly tunnel: Smooth;
  private readonly hall: ConvolverNode;
  /** Volume of everything, and what leaves for the loudspeakers. Between the two sits the limiter. */
  private readonly master: GainNode;
  private readonly output: GainNode;
  /** Stands in for our own limiter as long as that is not there. */
  private readonly compressor: DynamicsCompressorNode;
  private limiter: SynthNode<'vn-master'> | null = null;
  private limiterFailures = 0;
  private hallSince = 0;
  private hallOn = false;
  private open = false;
  private armedUntil = 0;
  private present = true;

  constructor(private readonly ctx: BaseAudioContext, private volumes: Volumes) {
    this.output = gainNode(ctx, 1, ctx.destination);
    const compressor = (this.compressor = ctx.createDynamicsCompressor());
    compressor.threshold.value = -9;
    compressor.ratio.value = 12;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.2;
    compressor.connect(this.output);
    const master = (this.master = gainNode(ctx, loudness(volumes.master), compressor));
    this.world = gainNode(ctx, 0, master);

    const engineVolume = gainNode(ctx, loudness(volumes.engine) * TRIM.engine, this.world);
    const roadVolume = gainNode(ctx, loudness(volumes.effects) * TRIM.road, this.world);
    // Burner and hits are loud enough to be thrown back by rock, tyres and wind are not.
    const loudVolume = gainNode(ctx, loudness(volumes.effects), this.world);
    const cueVolume = gainNode(ctx, loudness(volumes.effects) * TRIM.cues, this.world);
    const uiVolume = gainNode(ctx, loudness(volumes.effects) * TRIM.ui, master);
    const ambienceVolume = gainNode(ctx, loudness(volumes.ambience) * TRIM.ambience);
    const raceAir = gainNode(ctx, 0, this.world);
    const menuAir = gainNode(ctx, 0, master);
    ambienceVolume.connect(raceAir);
    ambienceVolume.connect(menuAir);
    this.raceAir = new Smooth(ctx, raceAir.gain);
    this.menuAir = new Smooth(ctx, menuAir.gain);
    this.volume = {
      master: new Smooth(ctx, master.gain), engine: new Smooth(ctx, engineVolume.gain), road: new Smooth(ctx, roadVolume.gain), loud: new Smooth(ctx, loudVolume.gain),
      cues: new Smooth(ctx, cueVolume.gain), ui: new Smooth(ctx, uiVolume.gain), ambience: new Smooth(ctx, ambienceVolume.gain),
    };

    this.engine = new Duck(ctx, engineVolume);
    this.road = new Duck(ctx, roadVolume);
    this.burner = gainNode(ctx, TRIM.burner, loudVolume);
    this.hits = gainNode(ctx, TRIM.hits, loudVolume);
    this.cues = gainNode(ctx, 1, cueVolume);
    this.ui = gainNode(ctx, 1, uiVolume);
    this.ambience = new Duck(ctx, ambienceVolume);

    // Rock wall: a first bounce from its side and a later, duller one from across the road.
    const send = gainNode(ctx, 0);
    engineVolume.connect(send);
    loudVolume.connect(gainNode(ctx, 0.6, send));
    this.wall = new Smooth(ctx, send.gain);
    const clean = ctx.createBiquadFilter();
    clean.type = 'highpass';
    clean.frequency.value = 220;
    send.connect(clean);
    const bounce = (seconds: number, hz: number, level: number): { time: Smooth; pan: StereoPannerNode } => {
      const delay = ctx.createDelay(0.2);
      delay.delayTime.value = seconds;
      const dull = ctx.createBiquadFilter();
      dull.type = 'lowpass';
      dull.frequency.value = hz;
      const pan = ctx.createStereoPanner();
      clean.connect(delay).connect(dull).connect(gainNode(ctx, level)).connect(pan).connect(this.world);
      return { time: new Smooth(ctx, delay.delayTime), pan };
    };
    const first = bounce(0.03, 3400, 0.5);
    const second = bounce(0.062, 1500, 0.32);
    this.near = first.time;
    this.far = second.time;
    this.wallPan = new Smooth(ctx, first.pan.pan);
    second.pan.pan.value = 0.2;

    // Tunnel: connected only while it is needed, a convolver is the most expensive node here.
    const hallSend = gainNode(ctx, 0);
    engineVolume.connect(hallSend);
    loudVolume.connect(hallSend);
    roadVolume.connect(gainNode(ctx, 0.6, hallSend));
    this.tunnel = new Smooth(ctx, hallSend.gain);
    this.hall = ctx.createConvolver();
    hallSend.connect(this.hall);
  }

  /** Call once the synths are loaded. Everything runs through the limiter: should it stop, there is a new one at once. */
  useLimiter(): void {
    this.limiter = new SynthNode(this.ctx, 'vn-master', [2], {}, () => {
      if (++this.limiterFailures < 3) this.useLimiter();
      else this.last(this.compressor);
    });
    this.limiter.connect(this.output);
    this.last(this.limiter.input);
  }

  private last(stage: AudioNode): void {
    this.master.disconnect();
    this.master.connect(stage);
  }

  setVolumes(v: Volumes): void {
    this.volumes = v;
    this.volume.master.to(this.present ? loudness(v.master) : 0, 0.04);
    this.volume.engine.to(loudness(v.engine) * TRIM.engine, 0.04);
    this.volume.road.to(loudness(v.effects) * TRIM.road, 0.04);
    this.volume.loud.to(loudness(v.effects), 0.04);
    this.volume.cues.to(loudness(v.effects) * TRIM.cues, 0.04);
    this.volume.ui.to(loudness(v.effects) * TRIM.ui, 0.04);
    this.volume.ambience.to(loudness(v.ambience) * TRIM.ambience, 0.04);
  }

  /**
   * Call every frame while the race runs. The gate closes by itself soon after the frames stop coming, so a frozen
   * page or a forgotten loop never leaves an engine droning.
   */
  keepOpen(): void {
    const now = this.ctx.currentTime;
    if (this.open && now < this.armedUntil - 0.4) return;
    const { gain } = this.world;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(1, now, 0.045);
    gain.setTargetAtTime(0, now + 0.75, 0.08);
    this.armedUntil = now + 0.75;
    this.open = true;
  }

  close(glide = 0.035): void {
    if (!this.open) return;
    this.open = false;
    const now = this.ctx.currentTime;
    this.world.gain.cancelScheduledValues(now);
    this.world.gain.setTargetAtTime(0, now, glide);
  }

  /** Fades everything out before the page goes to sleep, and in again when it is back. */
  setPresence(present: boolean): void {
    this.present = present;
    this.volume.master.to(present ? loudness(this.volumes.master) : 0, present ? 0.12 : 0.02);
  }

  /** After the finish the cars keep rolling behind the results; they should not compete with them. */
  setCalm(calm: boolean): void {
    this.engine.settle(calm ? db(-9) : 1, calm ? 0.8 : 0.05);
    this.road.settle(calm ? db(-9) : 1, calm ? 0.8 : 0.05);
  }

  /** Where the ambience is heard. */
  setAir(place: 'race' | 'menu' | 'off'): void {
    this.raceAir.to(place === 'race' ? 1 : 0, 0.25);
    this.menuAir.to(place === 'menu' ? 1 : 0, place === 'menu' ? 0.4 : 0.2);
  }

  /** `amount` 0..1 grows and closes in, `side` -1..1 is the direction of the wall. */
  setWall(amount: number, side: number): void {
    this.wall.to(amount, 0.05);
    this.near.to(0.044 - 0.025 * amount, 0.12);
    this.far.to(0.085 - 0.036 * amount, 0.12);
    this.wallPan.to(side, 0.2);
  }

  setHall(impulse: AudioBuffer): void {
    this.hall.buffer = impulse;
  }

  setTunnel(amount: number): void {
    const now = this.ctx.currentTime;
    this.tunnel.to(amount * 0.8, 0.12);
    if (amount > 0.01) {
      this.hallSince = now;
      if (!this.hallOn) this.hall.connect(this.world);
      this.hallOn = true;
    } else if (this.hallOn && now - this.hallSince > 3) {
      this.hall.disconnect();
      this.hallOn = false;
    }
  }

  /** Fades everything out; the context may be closed about 0.2 s later. */
  dispose(): void {
    this.volume.master.to(0, 0.03);
    this.limiter?.end(0.18);
  }
}
