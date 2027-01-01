import { DataUtils } from 'three';
import { atOnce, type Steps } from '../../core/pace';
import { createRandom } from '../road/noise';
import type { Fall } from './streamCourse';

/** Size of the picture of one fall: across it, and from the lip to the foot. */
export const SPLIT_WIDTH = 48;
export const SPLIT_HEIGHT = 96;

/** A knob of rock that the water has to go round. `u` -1..1 across the fall, `v` 0..1 down it. */
export interface Knob {
  u: number;
  v: number;
  /** Half its width, in the units of `u`. */
  r: number;
}

/** Half the width of the falling water at the share `v` of its way, metres. */
export function halfWidthAt(fall: Fall, v: number): number {
  return 0.5 * (fall.lip + (fall.foot - fall.lip) * Math.pow(v, 0.75)) * 1.25 + 0.06;
}

interface Split {
  data: Uint16Array<ArrayBuffer>;
  knobs: Knob[];
}

/**
 * How the water of one fall spreads out: some thousand drops are followed from the lip to the foot. They drift, go
 * round knobs of rock, are slowed down there and gather in strands below. The picture holds, for every place of the
 * fall: how much water passes, how many seconds after the lip, from which place of the lip, and how hard it strikes.
 */
export const splitWater = (fall: Fall, seed: number): Split => atOnce(splitting(fall, seed));

/** The same in steps. */
export function* splitting(fall: Fall, seed: number): Steps<Split> {
  const random = createRandom(seed * 104729 + 7);
  const gauss = (): number => (random() + random() + random() + random() - 2) * 0.87;
  const W = SPLIT_WIDTH;
  const H = SPLIT_HEIGHT;
  const { rows, length } = fall;

  const knobs: Knob[] = [];
  for (let i = 0; i < fall.ledges; i++) {
    const v = (i + 0.55 + 0.5 * (random() - 0.5)) / (fall.ledges + 0.35);
    const several = 1 + Math.floor(random() * 2.6);
    for (let k = 0; k < several; k++) knobs.push({ u: (random() - 0.5) * 1.3, v: v + (random() - 0.5) * 0.05, r: 0.09 + 0.16 * random() });
  }

  const speed = new Float32Array(H);
  const half = new Float32Array(H);
  for (let j = 0, k = 0; j < H; j++) {
    const way = (j / (H - 1)) * length;
    while (k < rows.length - 2 && rows[k + 1].way < way) k++;
    const t = Math.min(1, Math.max(0, (way - rows[k].way) / Math.max(1e-6, rows[k + 1].way - rows[k].way)));
    speed[j] = Math.max(0.6, rows[k].speed + (rows[k + 1].speed - rows[k].speed) * t);
    half[j] = halfWidthAt(fall, j / (H - 1));
  }

  const water = new Float32Array(W * H);
  const time = new Float32Array(W * H);
  const origin = new Float32Array(W * H);
  const blow = new Float32Array(W * H);
  const drops = 3600;
  const lip = fall.lip * 0.5;
  // The lip is worn into a few notches, most water goes through them.
  const notches = Array.from({ length: 2 + Math.floor(random() * 3) }, () => [(random() - 0.5) * 1.5, 0.12 + 0.25 * random()]);
  for (let n = 0; n < drops; n++) {
    if (n % 200 === 199) yield;
    const notch = notches[n % notches.length];
    let u = fall.height < 2.5 || random() < 0.55 ? (random() * 2 - 1) * 0.95 : notch[0] + gauss() * notch[1];
    if (u < -1 || u > 1) u = (random() * 2 - 1) * 0.95;
    const from = u * lip;
    let x = from;
    let sideways = gauss() * 0.12;
    let slow = 1;
    let t = 0;
    for (let j = 0; j < H; j++) {
      const v = j / (H - 1);
      const dv = length / (H - 1);
      const dt = (dv / speed[j]) * slow;
      let struck = 0;
      for (const k of knobs) {
        const above = (v - k.v) * length;
        if (above < -0.4 || above > dv * 1.01) continue;
        const o = x / half[j] - k.u;
        if (Math.abs(o) >= k.r) continue;
        sideways += Math.sign(o || random() - 0.5) * (1 - Math.abs(o) / k.r) * k.r * half[j] * (1.1 + 1.7 * random());
        slow = Math.min(3, slow + 0.9);
        struck = 1;
      }
      if (j > 0) x *= 1 + ((half[j] - half[j - 1]) / half[j - 1]) * 0.75;
      x += sideways * dt;
      sideways = sideways * Math.exp(-dt * 2.4) + gauss() * 0.5 * Math.sqrt(dt) * Math.min(1, 0.25 + half[j] * 0.3);
      slow += (1 - slow) * Math.min(1, dt * 3.5);
      t += dt;
      const at = (x / half[j]) * 0.5 * W + 0.5 * W - 0.5;
      const i0 = Math.floor(at);
      for (const i of [i0, i0 + 1]) {
        if (i < 0 || i >= W) continue;
        const w = 1 - Math.abs(at - i);
        const o = j * W + i;
        water[o] += w;
        time[o] += w * t;
        origin[o] += w * from;
        blow[o] += w * struck;
      }
    }
  }

  // Smooth out the grain of single drops, weighted by the water; empty places take the time of their neighbours.
  const usual = (drops / W) * 1.25;
  const data = new Uint16Array(W * H * 4);
  const half16 = DataUtils.toHalfFloat;
  let mean = 0;
  for (let j = 0; j < H; j++) {
    let rowTime = 0;
    let rowWater = 0;
    for (let i = 0; i < W; i++) {
      rowTime += time[j * W + i];
      rowWater += water[j * W + i];
    }
    if (rowWater > 0) mean = rowTime / rowWater;
    if (j % 16 === 15) yield;
    for (let i = 0; i < W; i++) {
      let w = 0;
      let t = mean * 0.5;
      let u = (((i + 0.5) / W) * 2 - 1) * lip * 0.5;
      let b = 0;
      let all = 0.5;
      let count = 0;
      for (let y = -2; y <= 2; y++) {
        for (let x = -1; x <= 1; x++) {
          const a = i + x;
          const c = j + y;
          if (a < 0 || a >= W || c < 0 || c >= H) continue;
          const o = c * W + a;
          const k = (2 - Math.abs(x)) * (3 - Math.abs(y));
          count += k;
          w += k * water[o];
          t += k * time[o];
          u += k * origin[o];
          b += k * blow[o];
          all += k * water[o];
        }
      }
      const o = (j * W + i) * 4;
      data[o] = half16(Math.min(4, w / count / usual));
      data[o + 1] = half16(t / all);
      data[o + 2] = half16(u / all);
      data[o + 3] = half16(Math.min(1, (b / all) * 1.6));
    }
  }
  return { data, knobs };
}
