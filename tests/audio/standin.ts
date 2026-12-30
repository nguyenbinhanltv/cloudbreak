/**
 * A stand-in for Web Audio that needs no browser: it runs the real processors of the audio thread block by block and
 * refuses numbers that a browser would refuse. Filters and gains only pass on who is connected to whom.
 */
interface Processor {
  process(inputs: Float32Array[][], outputs: Float32Array[][], parameters: Record<string, Float32Array>): boolean;
}
type ProcessorClass = (new (options: { processorOptions?: object }) => Processor) & { parameterDescriptors: { name: string; defaultValue: number }[] };

const RATE = 48000;
const BLOCK = 128;
const classes = new Map<string, ProcessorClass>();

const finite = (...values: number[]): void => {
  for (const v of values) if (!Number.isFinite(v)) throw new TypeError(`the browser refuses ${v}`);
};

/** An AudioParam whose glides arrive at once. */
class Param {
  private plan: { at: number; value: number }[] = [];

  constructor(private readonly clock: { currentTime: number }, private start = 0) {}

  get value(): number {
    let value = this.start;
    for (const step of this.plan) if (step.at <= this.clock.currentTime) value = step.value;
    return value;
  }

  set value(value: number) {
    this.setValueAtTime(value, this.clock.currentTime);
  }

  setValueAtTime(value: number, at: number): void {
    finite(value, at);
    if (at <= this.clock.currentTime) {
      this.start = value;
      this.plan = this.plan.filter((step) => step.at > at);
    } else this.plan.push({ at, value });
  }

  setTargetAtTime(value: number, at: number, glide: number): void {
    finite(glide);
    this.setValueAtTime(value, at);
  }

  cancelScheduledValues(from: number): void {
    finite(from);
    this.start = this.value;
    this.plan = this.plan.filter((step) => step.at < from);
  }
}

/** Any other node: a set of parameters with connections. */
class Node {
  readonly targets = new Set<Node>();
  [name: string]: unknown;

  constructor(ctx: StandIn, params: readonly string[] = []) {
    for (const name of params) this[name] = new Param(ctx);
  }

  connect(target: Node): Node {
    this.targets.add(target);
    return target;
  }

  disconnect(): void {
    this.targets.clear();
  }

  /** Whether what it plays arrives there. */
  reaches(end: Node, seen = new Set<Node>()): boolean {
    if (this === end) return true;
    seen.add(this);
    for (const next of this.targets) if (!seen.has(next) && next.reaches(end, seen)) return true;
    return false;
  }
}

/** Throws when a synth of this name is built or asked for a block; null when nothing is wrong with it. */
export type Fault = { name: string; when: 'built' | 'playing'; left: number } | null;

export class Synth extends Node {
  readonly parameters: Map<string, Param>;
  onprocessorerror: ((event: { message: string }) => void) | null = null;
  /** RMS of the last block. */
  level = 0;
  /** What the browser would still ask for blocks. */
  alive = true;
  private processor: Processor | null = null;
  private readonly outputs: Float32Array[][];
  private readonly inputs: Float32Array[][];

  constructor(private readonly ctx: StandIn, readonly name: string, private readonly options: { numberOfInputs: number; outputChannelCount: number[]; processorOptions?: object }) {
    super(ctx);
    const made = classes.get(name);
    if (!made) throw new Error(`${name} is not registered`);
    this.parameters = new Map(made.parameterDescriptors.map((d) => [d.name, new Param(ctx, d.defaultValue)]));
    this.outputs = options.outputChannelCount.map((n) => Array.from({ length: n }, () => new Float32Array(BLOCK)));
    this.inputs = Array.from({ length: options.numberOfInputs }, () => [new Float32Array(BLOCK).fill(0.1), new Float32Array(BLOCK).fill(0.1)]);
    ctx.synths.push(this);
  }

  value(name: string): number {
    return this.parameters.get(name)!.value;
  }

  render(): void {
    if (!this.alive) return;
    const { fault } = this.ctx;
    const hurt = (when: 'built' | 'playing'): void => {
      if (fault?.name !== this.name || fault.when !== when || fault.left <= 0) return;
      fault.left--;
      throw new Error('made up');
    };
    for (const channel of this.outputs.flat()) channel.fill(0);
    try {
      if (!this.processor) {
        hurt('built');
        this.processor = new (classes.get(this.name)!)(this.options);
      }
      hurt('playing');
      const parameters = Object.fromEntries([...this.parameters].map(([key, p]) => [key, new Float32Array([p.value])]));
      this.alive = this.processor.process(this.inputs, this.outputs, parameters);
    } catch (error) {
      // As in a browser: silent from now on, and the page hears about it a little later.
      this.alive = false;
      for (const channel of this.outputs.flat()) channel.fill(0);
      setTimeout(() => this.onprocessorerror?.({ message: String(error) }));
    }
    let sum = 0;
    for (const v of this.outputs[0][0]) sum += v * v;
    this.level = Math.sqrt(sum / BLOCK);
  }
}

export class StandIn {
  readonly sampleRate = RATE;
  currentTime = 0;
  readonly destination = new Node(this);
  readonly synths: Synth[] = [];
  fault: Fault = null;
  /** How many attempts to fetch the script of the synths fail. */
  offline = 0;
  readonly asked: string[] = [];
  /** Of a context with a loudspeaker: a browser stops the clock of one that sleeps. */
  state: 'running' | 'suspended' | 'closed' = 'running';
  /** For isLive(): only contexts without a loudspeaker have it. */
  declare startRendering?: true;
  readonly audioWorklet = {
    addModule: async (url: string): Promise<void> => {
      this.asked.push(url);
      if (this.offline-- > 0) throw new Error('no connection');
      await registerProcessors();
    },
  };

  constructor(live = false) {
    if (!live) this.startRendering = true;
  }

  suspend = async (): Promise<void> => void (this.state = 'suspended');
  resume = async (): Promise<void> => void (this.state = 'running');
  close = async (): Promise<void> => void (this.state = 'closed');
  addEventListener = (): void => undefined;
  removeEventListener = (): void => undefined;

  createGain = (): Node => new Node(this, ['gain']);
  createStereoPanner = (): Node => new Node(this, ['pan']);
  createBiquadFilter = (): Node => new Node(this, ['frequency', 'Q']);
  createDelay = (): Node => new Node(this, ['delayTime']);
  createConvolver = (): Node => new Node(this);
  createDynamicsCompressor = (): Node => new Node(this, ['threshold', 'ratio', 'attack', 'release']);
  createBuffer = (_channels: number, length: number): object => ({ duration: length / RATE, copyToChannel: () => undefined });
  createBufferSource = (): Node => {
    const node = new Node(this, ['playbackRate']);
    node.start = (at: number) => finite(at);
    node.stop = () => undefined;
    return node;
  };

  /** Lets the audio thread work for a while. Timers and messages of the page are up to the test. */
  play(seconds: number): void {
    if (this.state !== 'running') return;
    for (const end = this.currentTime + seconds; this.currentTime < end; this.currentTime += BLOCK / RATE) for (const synth of this.synths) synth.render();
  }

  /** The synths of this name that are still at work and heard. */
  heard(name: string): Synth[] {
    return this.synths.filter((s) => s.name === name && s.alive && s.reaches(this.destination));
  }
}

let registered: Promise<unknown> | null = null;
/** Loads the script of the audio thread into this one. */
function registerProcessors(): Promise<unknown> {
  registered ??= (async () => {
    Object.assign(globalThis, {
      sampleRate: RATE, AudioWorkletProcessor: class {}, registerProcessor: (name: string, made: ProcessorClass) => classes.set(name, made),
      AudioWorkletNode: Synth, window: globalThis.window ?? globalThis,
    });
    await import('../../src/audio/worklet/processors');
  })();
  return registered;
}
