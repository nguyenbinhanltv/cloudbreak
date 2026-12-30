import { buildSound, SOUND_NAMES, type SoundName } from './dsp/oneshots';
import { isAwake, isLive } from './nodes';
// Part of the script: a frame without an origin of its own may not start one from a file.
import BankWorker from './worklet/bankWorker?worker&inline';

export interface PlayOptions {
  gain?: number;
  /** Playback speed; also shifts the pitch. */
  rate?: number;
  /** -1..1 */
  pan?: number;
  /** Seconds from now. */
  delay?: number;
  /** Hz, for things far away. */
  lowpass?: number;
  /** A signal the player must not miss: plays however much is ringing already. */
  signal?: boolean;
}

/** Interface sounds first: they are needed as soon as the player touches anything. */
const ORDER: readonly SoundName[] = [...SOUND_NAMES.filter((n) => n.startsWith('ui')), ...SOUND_NAMES.filter((n) => !n.startsWith('ui'))];
const MAX_PLAYING = 28;
/** Milliseconds a sound may come late without feeling detached from its cause. */
const PATIENCE = 400;
/** Milliseconds without a sign of life after which the worker is given up. One sound takes a fraction of a second. */
const SILENCE = 10000;

/** Prepares every one-shot sound once and plays them. */
export class SoundBank {
  /** Resolves when all sounds are ready. */
  readonly loaded: Promise<void>;
  private readonly buffers = new Map<SoundName, AudioBuffer>();
  private readonly playing = new Set<AudioBufferSourceNode>();
  private worker: Worker | null = null;
  private disposed = false;
  /** The latest request that could not be played yet, usually the very first click of a session. */
  private late: { name: SoundName; target: AudioNode; options: PlayOptions; at: number } | null = null;

  constructor(private readonly ctx: BaseAudioContext) {
    this.loaded = this.build();
    if (isLive(ctx)) ctx.addEventListener('statechange', this.replay);
  }

  private readonly replay = (): void => {
    const { late, ctx } = this;
    if (!late || !isAwake(ctx) || !this.buffers.has(late.name)) return;
    this.late = null;
    if (performance.now() - late.at < PATIENCE) this.play(late.name, late.target, late.options);
  };

  private async build(): Promise<void> {
    const missing = new Set(ORDER);
    let patience = 0;
    try {
      this.worker = new BankWorker();
      await new Promise<void>((resolve, reject) => {
        const wait = (): void => {
          clearTimeout(patience);
          patience = window.setTimeout(() => reject(new Error('worker silent')), SILENCE);
        };
        wait();
        this.worker!.onerror = () => reject(new Error('worker failed'));
        this.worker!.onmessage = (event: MessageEvent<{ name: SoundName; channels: Float32Array<ArrayBuffer>[] }>) => {
          wait();
          this.store(event.data.name, event.data.channels);
          missing.delete(event.data.name);
          if (missing.size === 0) resolve();
        };
        this.worker!.postMessage({ names: ORDER, fs: this.ctx.sampleRate });
      });
    } catch {
      // No worker, or one that is stuck: compute on this thread, one sound per task.
      this.worker?.terminate();
      for (const name of missing) {
        await new Promise((resolve) => setTimeout(resolve));
        if (this.disposed) return;
        this.store(name, buildSound(name, this.ctx.sampleRate) as Float32Array<ArrayBuffer>[]);
      }
    }
    clearTimeout(patience);
    this.worker?.terminate();
    this.worker = null;
  }

  private store(name: SoundName, channels: Float32Array<ArrayBuffer>[]): void {
    const buffer = this.ctx.createBuffer(channels.length, channels[0].length, this.ctx.sampleRate);
    channels.forEach((c, i) => buffer.copyToChannel(c, i));
    this.buffers.set(name, buffer);
    this.replay();
  }

  get(name: SoundName): AudioBuffer | undefined {
    return this.buffers.get(name);
  }

  /** Plays into `target`. Does nothing when too many are ringing already, except for signals. */
  play(name: SoundName, target: AudioNode, o: PlayOptions = {}): void {
    const { ctx } = this;
    const buffer = this.buffers.get(name);
    if (!buffer || !isAwake(ctx)) {
      this.late = { name, target, options: o, at: performance.now() };
      return;
    }
    if (this.disposed || (this.playing.size >= MAX_PLAYING && !o.signal)) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = o.rate ?? 1;
    const gain = ctx.createGain();
    gain.gain.value = o.gain ?? 1;
    let last: AudioNode = source.connect(gain);
    if (o.lowpass && o.lowpass < 15000) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = o.lowpass;
      filter.Q.value = 0.5;
      last = last.connect(filter);
    }
    if (o.pan) {
      const pan = ctx.createStereoPanner();
      pan.pan.value = o.pan;
      last = last.connect(pan);
    }
    last.connect(target);
    this.playing.add(source);
    source.onended = () => {
      this.playing.delete(source);
      last.disconnect();
    };
    source.start(ctx.currentTime + (o.delay ?? 0));
  }

  /** Plays a sound round and round into `target` until it is stopped. Null while it is not ready. */
  loop(name: SoundName, target: AudioNode): AudioBufferSourceNode | null {
    const buffer = this.buffers.get(name);
    if (!buffer || this.disposed || !isAwake(this.ctx)) return null;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(target);
    source.start();
    return source;
  }

  dispose(): void {
    this.disposed = true;
    this.late = null;
    if (isLive(this.ctx)) this.ctx.removeEventListener('statechange', this.replay);
    this.worker?.terminate();
    this.worker = null;
    for (const source of this.playing) source.stop();
    this.playing.clear();
    this.buffers.clear();
  }
}
