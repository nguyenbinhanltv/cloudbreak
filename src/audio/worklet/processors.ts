/** Entry point of the audio thread. Vite compiles it into its own file; see `workletUrl` in nodes.ts. */
import { AmbienceSynth } from '../dsp/ambience';
import { EngineSynth } from '../dsp/engine';
import { ENGINES, type EngineKind } from '../dsp/engineProfiles';
import { Limiter } from '../dsp/limiter';
import { RivalSynth } from '../dsp/rival';
import { RoadSynth } from '../dsp/road';
import { SPEC, type ParamName, type ProcessorName } from './spec';

// The DOM library has no types for the worklet scope.
declare const sampleRate: number;
declare class AudioWorkletProcessor {}
declare function registerProcessor(name: string, processor: new (options: { processorOptions?: ProcessorOptions }) => AudioWorkletProcessor): void;

export interface ProcessorOptions {
  engine?: EngineKind;
  seed?: number;
}

type Controls<P extends ProcessorName> = Record<ParamName<P>, number>;
type Render<P extends ProcessorName> = (inputs: Float32Array[][], outputs: Float32Array[][], controls: Controls<P>) => void;

function define<P extends ProcessorName>(name: P, create: (options: ProcessorOptions) => Render<P>): void {
  const keys = Object.keys(SPEC[name]) as ParamName<P>[];
  registerProcessor(name, class extends AudioWorkletProcessor {
    static get parameterDescriptors(): object[] {
      return keys.map((key) => ({ name: key, defaultValue: (SPEC[name] as Record<string, number>)[key], automationRate: 'k-rate' }));
    }

    private readonly controls = { ...SPEC[name] } as Controls<P>;
    private readonly render: Render<P>;

    constructor(options: { processorOptions?: ProcessorOptions }) {
      super();
      this.render = create(options.processorOptions ?? {});
    }

    process(inputs: Float32Array[][], outputs: Float32Array[][], parameters: Record<string, Float32Array>): boolean {
      const run = parameters.run[0];
      if (run < 0) return false;
      // Outputs arrive filled with zeros, so resting costs nothing.
      if (run < 0.5) return true;
      const { controls } = this;
      for (const key of keys) (controls as Record<string, number>)[key] = parameters[key][0];
      this.render(inputs, outputs, controls);
      // A filter never gets rid of a value that is not a number. Stopping lets the other side build a new synth.
      for (const channels of outputs) for (const channel of channels) {
        if (Number.isFinite(channel[channel.length - 1])) continue;
        for (const all of outputs) for (const c of all) c.fill(0);
        throw new Error('the output is not a number');
      }
      return true;
    }
  });
}

define('vn-engine', ({ engine = 'v8', seed = 7 }) => {
  const synth = new EngineSynth(sampleRate, ENGINES[engine] ?? ENGINES.v8, seed);
  return (_, [out], c) => synth.render(out[0], out[1], c);
});

define('vn-rival', ({ seed = 11 }) => {
  const synth = new RivalSynth(sampleRate, seed);
  return (_, [out], c) => synth.render(out[0], c);
});

define('vn-road', ({ seed = 5 }) => {
  const synth = new RoadSynth(sampleRate, seed);
  return (_, [road, burner], c) => synth.render(road[0], road[1], burner[0], burner[1], c);
});

define('vn-ambience', ({ seed = 21 }) => {
  const synth = new AmbienceSynth(sampleRate, seed);
  return (_, [out], c) => synth.render(out[0], out[1], c);
});

define('vn-master', () => {
  const limiter = new Limiter(sampleRate);
  const silence = new Float32Array(128);
  return ([input], [out]) => {
    const left = input[0] ?? silence;
    limiter.process(left, input[1] ?? left, out[0], out[1]);
  };
});
