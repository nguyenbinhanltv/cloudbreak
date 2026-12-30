/** Invented land for brooks and falls. No place of the game. The road runs along z = 0, the mountain is at -z. */
import type { Color, Vector3 } from 'three';
import type { StreamsPlan } from '../src/world/plans/streams';
import { layers, noise, smooth, toLine } from './water-kit';

export interface StreamPlace {
  heightAt(x: number, z: number): number;
  paint(x: number, z: number, y: number, normal: Vector3, out: Color): void;
  plan: StreamsPlan;
  /** Height of the road along x. */
  road(x: number): number;
  start: [eye: [number, number, number], target: [number, number, number], fov?: number];
  weather: string;
}

const onRoad = (z: number): number => smooth(9, 4.6, Math.abs(z));
const green = (x: number, z: number, y: number, n: Vector3, out: Color): void => {
  const m = layers(x / 4, z / 4 + y / 5);
  if (Math.abs(z) < 4.4) out.setRGB(0.05, 0.05, 0.052);
  else {
    const g = smooth(0.55, 0.8, n.y + 0.25 * (m - 0.5));
    out.setRGB(0.15 - 0.105 * g, 0.145 - 0.07 * g, 0.13 - 0.105 * g).multiplyScalar(0.6 + 0.8 * m);
  }
};

/** A cliff of sixty metres in a hollow of the mountain, a brook from its foot under the road and down the valley. */
const cliff: StreamPlace = {
  heightAt(x, z) {
    const rough = layers(x / 17, z / 17) - 0.5;
    const rim = -56 - 34 * Math.exp(-((x / 34) ** 2)) + rough * 13;
    const gully = 5.5 * Math.exp(-(((x - 5 * Math.sin(z / 19)) / 9) ** 2));
    const up = smooth(rim, rim - 13, z) * 61 + Math.max(0, rim - 13 - z) * 0.16;
    const slope = z < 0 ? 0.3 * Math.max(0, -z - 6) * (z > rim ? 1 : -rim / Math.max(1, -z)) : -0.42 * Math.max(0, z - 6);
    const y = 24 + slope + up - gully * smooth(2, 12, Math.abs(z)) * (z > 0 ? 1 : 0.3) + (z < 0 ? 0.9 * smooth(3, 7, -z) : 0) + (layers(x / 9, z / 9) - 0.5) * 3.2 + rough * 6 * smooth(10, 40, Math.abs(z));
    return y + (24 - y) * onRoad(z);
  },
  paint: green,
  plan: { streams: [{ course: [[-14, -260], [-6, -200], [4, -150, 4], [1, -108, 5], [0, -92, 5.5], [0, -76, 5.5], [2, -58, 4], [-3, -38, 3.4], [3, -20, 3.2], [2, -6, 3], [2, 8, 3], [-2, 30, 3.4], [5, 60, 3.6], [0, 100, 4]] }] },
  road: () => 24,
  start: [[34, 26.4, 3], [0, 46, -78], 60],
  weather: 'cloudy-morning',
};

/** A steep ravine: one small fall after the other. */
const RAVINE: [number, number][] = [[-20, -240], [8, -190], [-6, -150], [10, -112], [-4, -78], [6, -46], [0, -18], [0, 14], [8, 60], [-4, 120]];
const steps: StreamPlace = {
  heightAt(x, z) {
    const { d, s } = toLine(RAVINE, x, z);
    const way = 251 - s;
    // The bed goes down in benches.
    const benches = way > 0 ? (() => { const k = way / 27 + 0.25 * noise(way / 40, 2); const i = Math.floor(k); return 27 * 0.62 * (i + smooth(0.0, 0.13, k - i) + 0.05 * (k - i)); })() : way * 0.4;
    const side = 0.75 * Math.max(0, d - 2.5) * smooth(2.5, 14, d) + (layers(x / 14, z / 14) - 0.5) * 9 * smooth(2, 22, d) + (layers(x / 4, z / 4) - 0.5) * 1.6;
    const y = (z < 0 ? 32.6 : 31) + benches + side;
    return y + (32 - y) * onRoad(z);
  },
  paint: green,
  plan: { streams: [{ course: RAVINE.map(([x, z]) => [x, z, 2.6] as const) }] },
  road: () => 32,
  start: [[17, 34.4, 2.5], [0, 38, -26], 60],
  weather: 'golden-hour',
};

/** Rice terraces with a channel along the contours and spouts from step to step. */
const level = (x: number, z: number): number => 0.17 * -z + 5 * Math.sin(x / 70) + 6 * (layers(x / 160, z / 160) - 0.5);
const STEP = 1.6;
const terraces: StreamPlace = {
  heightAt(x, z) {
    const h = level(x, z) / STEP;
    const i = Math.floor(h);
    const f = h - i;
    const y = 40 + STEP * (i + smooth(0.9, 1, f)) + 0.28 * smooth(0.82, 0.88, f) * smooth(0.95, 0.9, f);
    return y + (40 - y) * onRoad(z);
  },
  paint(x, z, y, n, out) {
    const m = layers(x / 2, z / 2);
    if (Math.abs(z) < 4.4) out.setRGB(0.05, 0.05, 0.052);
    else if (n.y < 0.9) out.setRGB(0.07, 0.085, 0.025).multiplyScalar(0.6 + 0.8 * m);
    else out.setRGB(0.42, 0.3, 0.06).multiplyScalar(0.75 + 0.5 * m);
  },
  get plan(): StreamsPlan {
    // Down the slope, with the exact height of every step given.
    const spill = (x0: number, z0: number, z1: number, width: number): [number, number, number, number][] => {
      const points: [number, number, number, number][] = [];
      let last = Math.floor(level(x0, z0) / STEP);
      for (let z = z0; z < z1; z += 0.25) {
        const i = Math.floor(level(x0, z) / STEP + 0.02);
        if (i < last) {
          points.push([x0, z - 0.3, width, 40 + STEP * (last + 0) + 0.12], [x0, z - 0.05, width, 40 + STEP * i + 0.06]);
          last = i;
        }
      }
      return points;
    };
    const streams: StreamsPlan['streams'][number][] = [];
    for (let k = 0; k < 7; k++) streams.push({ kind: 'channel', width: 0.7, course: spill(-60 + k * 21, -110 + (k % 3) * 14, -8, 0.5 + 0.12 * (k % 3)) });
    return { streams };
  },
  road: () => 40,
  start: [[12, 42.4, 3], [-8, 46, -40], 60],
  weather: 'golden-hour',
};

export const STREAM_PLACES: Record<string, StreamPlace> = { cliff, steps, terraces };
