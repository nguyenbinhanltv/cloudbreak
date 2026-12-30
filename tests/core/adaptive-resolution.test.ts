import { describe, expect, it } from 'vitest';
import { AdaptiveResolution } from '../../src/core/AdaptiveResolution';

/** Runs a machine whose GPU time is `fixed + perPixel * ratio²` and whose display ticks at `hz`. */
function run(a: AdaptiveResolution, seconds: number, o: { fixed: number; perPixel: number; hz: number; gpuTimer: boolean; cpu?: number }) {
  const history: number[] = [];
  for (let t = 0; t < seconds * 1000; ) {
    const gpu = o.fixed + o.perPixel * a.ratio * a.ratio;
    const tick = 1000 / o.hz;
    const frame = Math.ceil(Math.max(gpu, o.cpu ?? 0) / tick - 1e-6) * tick;
    if (a.sample(frame, o.gpuTimer ? gpu : null)) history.push(a.ratio);
    t += frame;
  }
  return { gpu: o.fixed + o.perPixel * a.ratio * a.ratio, history };
}

describe('AdaptiveResolution', () => {
  it('keeps full resolution when the GPU has room', () => {
    const a = new AdaptiveResolution(0.75, 1.5);
    expect(run(a, 20, { fixed: 2, perPixel: 3, hz: 60, gpuTimer: true }).history).toEqual([]);
    expect(a.ratio).toBe(1.5);
  });

  it('settles under the budget and stops changing', () => {
    const a = new AdaptiveResolution(0.6, 2);
    const first = run(a, 12, { fixed: 4, perPixel: 7, hz: 60, gpuTimer: true });
    expect(first.gpu).toBeLessThan(14.5);
    expect(a.ratio).toBeGreaterThan(0.9);
    expect(run(a, 20, { fixed: 4, perPixel: 7, hz: 60, gpuTimer: true }).history.length).toBeLessThanOrEqual(1);
  });

  it('comes back up when the load drops', () => {
    const a = new AdaptiveResolution(0.6, 1.5);
    run(a, 12, { fixed: 6, perPixel: 9, hz: 60, gpuTimer: true });
    const low = a.ratio;
    run(a, 30, { fixed: 2, perPixel: 3, hz: 60, gpuTimer: true });
    expect(a.ratio).toBeGreaterThan(low);
    expect(a.ratio).toBe(1.5);
  });

  it('works from frame intervals when GPU time is unknown', () => {
    const a = new AdaptiveResolution(0.6, 2);
    const end = run(a, 20, { fixed: 4, perPixel: 7, hz: 60, gpuTimer: false });
    expect(end.gpu).toBeLessThan(16.7);
  });

  it('does not blur the picture when the limit is the processor or a 30 Hz cap', () => {
    const a = new AdaptiveResolution(0.6, 1.5);
    run(a, 20, { fixed: 2, perPixel: 2, hz: 60, gpuTimer: false, cpu: 24 });
    expect(a.ratio).toBe(1.5);
    const b = new AdaptiveResolution(0.6, 1.5);
    run(b, 20, { fixed: 2, perPixel: 2, hz: 30, gpuTimer: false });
    expect(b.ratio).toBe(1.5);
  });

  it('says when a lower level is needed, and only then', () => {
    const after = (o: Parameters<typeof run>[2], min = 0.85, max = 1): boolean => {
      const a = new AdaptiveResolution(min, max);
      run(a, 20, o);
      return a.strained;
    };
    for (const gpuTimer of [true, false]) {
      expect(after({ fixed: 14, perPixel: 26, hz: 60, gpuTimer }), 'weak card').toBe(true);
      expect(after({ fixed: 14, perPixel: 26, hz: 60, gpuTimer }, 0.7, 0.7), 'weak card, nothing to give from the start').toBe(gpuTimer);
      expect(after({ fixed: 30, perPixel: 60, hz: 60, gpuTimer }, 0.7, 0.7), 'very weak card').toBe(true);
      expect(after({ fixed: 4, perPixel: 9, hz: 60, gpuTimer }), 'strong card').toBe(false);
      expect(after({ fixed: 2, perPixel: 2, hz: 30, gpuTimer }), 'display at 30 Hz').toBe(false);
      expect(after({ fixed: 2, perPixel: 2, hz: 30, gpuTimer }, 0.7, 0.7), 'display at 30 Hz, nothing to give').toBe(false);
      expect(after({ fixed: 2, perPixel: 2, hz: 60, gpuTimer, cpu: 45 }), 'very slow processor').toBe(true);
    }
  });

  it('ignores a GPU time that counts several frames at once', () => {
    const a = new AdaptiveResolution(0.85, 1.5);
    for (let i = 0; i < 1800; i++) a.sample(16.7, 34);
    expect(a.ratio).toBe(1.5);
    // Missed frames still count.
    for (let i = 0; i < 1800; i++) a.sample(a.ratio > 1.1 ? 25 : 16.7, 42);
    expect(a.ratio).toBeLessThanOrEqual(1.15);
  });
});
