import type { PerspectiveCamera } from 'three';
import { Vector3 } from 'three';
import { SPEC, type ParamName, type ProcessorName } from './worklet/spec';
import type { ProcessorOptions } from './worklet/processors';
// Compiled to its own script by Vite, in development and in the build alike.
import workletUrl from './worklet/processors.ts?worker&url';

/** A context with a device behind it, as opposed to an offline one. */
export const isLive = (ctx: BaseAudioContext | null): ctx is AudioContext => ctx !== null && !('startRendering' in ctx);

/**
 * False while a live context sleeps (sound not allowed yet, page hidden, phone call). Its clock stands still then, so
 * everything scheduled would pile up at one moment and burst out on waking.
 */
export const isAwake = (ctx: BaseAudioContext): boolean => !isLive(ctx) || ctx.state === 'running';

/** `attempt` counts from 0: a browser never asks again for an address that has failed once, so every attempt gets its own. */
export async function loadWorklet(ctx: BaseAudioContext, attempt = 0): Promise<boolean> {
  const url = attempt === 0 ? workletUrl : `${workletUrl}${workletUrl.includes('?') ? '&' : '?'}again=${attempt}`;
  try {
    await ctx.audioWorklet.addModule(url);
    return true;
  } catch (error) {
    if (attempt === 0) console.info('[audio] continuing without the synth worklet:', error);
    return false;
  }
}

/** An AudioParam that only ever glides, and is left alone while its target stays the same. */
export class Smooth {
  private target: number;

  constructor(private readonly ctx: BaseAudioContext, public param: AudioParam) {
    this.target = param.value;
  }

  /** Approaches `value`; about 95 % of the way after three times `glide` seconds. */
  to(value: number, glide = 0.03): void {
    // Asked this way round, a value that is not a number changes nothing. The browser would throw.
    if (!(Math.abs(value - this.target) > 1e-4 * Math.abs(this.target) + 1e-6)) return;
    this.target = value;
    this.param.setTargetAtTime(value, this.ctx.currentTime, glide);
  }

  /** Immediate, for switches and for values nobody can hear changing. */
  set(value: number): void {
    this.target = value;
    this.param.cancelScheduledValues(this.ctx.currentTime);
    this.param.setValueAtTime(value, this.ctx.currentTime);
  }

  /** Goes on with another parameter, from where the last one was heading. */
  move(param: AudioParam): void {
    this.param = param;
    param.value = this.target;
  }
}

/** Milliseconds before a synth that stopped is built again; the last one holds for all further failures. */
const PATIENCE = [0, 0, 1000, 4000];
/** Milliseconds of work after which earlier failures are forgotten. */
const HEALTHY = 20000;

/**
 * One synth on the audio thread with typed parameters. A processor that throws is silent for ever, so a new one takes
 * its place, with the same connections and the values of the moment.
 */
export class SynthNode<P extends ProcessorName> {
  readonly p: Record<ParamName<P>, Smooth>;
  private node: AudioWorkletNode;
  private readonly links: [target: AudioNode, output: number][] = [];
  private resting = false;
  private ended = false;
  private failures = 0;
  private bornAt = 0;
  private retry = 0;

  /** `failed` is called instead of a new start, for an owner who knows something better. */
  constructor(
    private readonly ctx: BaseAudioContext, private readonly name: P, private readonly outputs: number[], private readonly options: ProcessorOptions = {},
    private readonly failed?: () => void,
  ) {
    this.node = this.build();
    const p = {} as Record<ParamName<P>, Smooth>;
    for (const key of Object.keys(SPEC[name]) as ParamName<P>[]) p[key] = new Smooth(ctx, this.node.parameters.get(key)!);
    this.p = p;
  }

  private build(): AudioWorkletNode {
    const { ctx, name, outputs, options } = this;
    const node = new AudioWorkletNode(ctx, name, {
      numberOfInputs: name === 'vn-master' ? 1 : 0,
      numberOfOutputs: outputs.length,
      outputChannelCount: outputs,
      channelCount: 2,
      channelCountMode: 'explicit',
      processorOptions: options,
    });
    node.onprocessorerror = this.onError;
    this.bornAt = performance.now();
    return node;
  }

  private readonly onError = (event: Event): void => {
    const now = performance.now();
    if (now - this.bornAt > HEALTHY) this.failures = 0;
    if (this.failures < 2) console.info(`[audio] ${this.name} stopped after an error:`, (event as ErrorEvent).message);
    this.node.disconnect();
    if (this.ended) return;
    if (this.failed) {
      this.ended = true;
      this.failed();
      return;
    }
    this.retry = window.setTimeout(this.replace, PATIENCE[Math.min(this.failures++, PATIENCE.length - 1)]);
  };

  private readonly replace = (): void => {
    this.node = this.build();
    for (const key of Object.keys(this.p) as ParamName<P>[]) this.p[key].move(this.node.parameters.get(key)!);
    this.rest(this.resting);
    for (const [target, output] of this.links) this.node.connect(target, output);
  };

  connect(target: AudioNode, output = 0): void {
    this.links.push([target, output]);
    this.node.connect(target, output);
  }

  /** Where the sound goes in, for those that work on that of others. */
  get input(): AudioNode {
    return this.node;
  }

  /** Stops computing `after` seconds from now (once the sound has faded), or wakes up again. */
  rest(resting: boolean, after = 0): void {
    this.resting = resting;
    const { param } = this.p['run' as ParamName<P>];
    const now = this.ctx.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(resting ? 0 : 1, now + after);
  }

  /** Ends the processor `after` seconds from now, so that the browser can free it. */
  end(after: number): void {
    this.ended = true;
    clearTimeout(this.retry);
    const { param } = this.p['run' as ParamName<P>];
    const now = this.ctx.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(-1, now + after);
    // The last value has to reach the audio thread before the node loses its connections.
    setTimeout(() => this.node.disconnect(), after * 1000 + 200);
  }
}

export function gainNode(ctx: BaseAudioContext, value: number, target?: AudioNode): GainNode {
  const node = ctx.createGain();
  node.gain.value = value;
  if (target) node.connect(target);
  return node;
}

/** Decibels to a linear factor. */
export const db = (value: number): number => 10 ** (value / 20);

/** Where the ears are: the camera. */
export class Listener {
  private readonly position = new Vector3();
  private readonly right = new Vector3(1, 0, 0);
  private readonly back = new Vector3(0, 0, 1);

  update(camera: PerspectiveCamera): void {
    camera.getWorldPosition(this.position);
    this.right.setFromMatrixColumn(camera.matrixWorld, 0);
    this.back.setFromMatrixColumn(camera.matrixWorld, 2);
  }

  distanceTo(point: Vector3): number {
    return this.position.distanceTo(point);
  }

  /** -1 left .. 1 right. Close sources stay near the middle, as in real life. */
  panOf(point: Vector3): number {
    return Math.max(-0.9, Math.min(0.9, this.along(this.right, point) / (this.distanceTo(point) + 3)));
  }

  /** 0 in front .. 1 straight behind. */
  behind(point: Vector3): number {
    return Math.max(0, this.along(this.back, point) / (this.distanceTo(point) + 1));
  }

  private along(axis: Vector3, point: Vector3): number {
    return (point.x - this.position.x) * axis.x + (point.y - this.position.y) * axis.y + (point.z - this.position.z) * axis.z;
  }
}

/** Pitch shift of a moving source, taken from how fast its distance changes. */
export class Doppler {
  private last = -1;
  private speed = 0;

  reset(): void {
    this.last = -1;
    this.speed = 0;
  }

  /** `dt` is real time, so that slow motion sounds slow. */
  step(distance: number, dt: number): number {
    if (dt > 1e-4) {
      const speed = (distance - this.last) / dt;
      // A jump is a camera cut or a respawn, not a movement.
      if (this.last >= 0 && Math.abs(speed) < 140) this.speed += (speed - this.speed) * (1 - Math.exp(-dt / 0.09));
      this.last = distance;
    }
    return Math.max(0.74, Math.min(1.4, 343 / (343 + this.speed)));
  }
}
