import type { StreamDef, StreamPoint } from '../plans/streams';
import type { RoadPath } from '../RoadPath';
import { createRandom } from '../road/noise';
import type { TerrainQuery } from '../types';

/** Metres between two samples of the way of the water. */
const DS = 0.5;
const GRAVITY = 9.81;
/** Falling water ends up at this speed: the air holds it back. */
const TERMINAL = 24;

/** One cross-section of running water. */
export interface Row {
  x: number;
  y: number;
  z: number;
  /** Direction downstream on the map. */
  dx: number;
  dz: number;
  /** Half the width of the water. */
  half: number;
  /** Metres along the way of the water, and seconds it has been under way. */
  s: number;
  time: number;
  speed: number;
  /** 0 calm … 1 white water. */
  white: number;
  /** Metres to the road; Infinity when it is far. */
  road: number;
}

/** A line of rows without a gap. */
export interface Reach {
  rows: Row[];
  channel: boolean;
  flow: number;
}

/** One place on the way down a fall. */
export interface FallRow {
  x: number;
  y: number;
  z: number;
  /** The rock behind it. */
  rockX: number;
  rockY: number;
  rockZ: number;
  /** Metres along the way of the water from the lip. */
  way: number;
  speed: number;
}

export interface Fall {
  rows: FallRow[];
  /** Direction away from the rock, on the map. */
  dx: number;
  dz: number;
  height: number;
  length: number;
  /** Width of the water at the lip and at the foot. */
  lip: number;
  foot: number;
  flow: number;
  ledges: number;
  mist: number;
  /** Metres to the road. */
  road: number;
  channel: boolean;
}

export interface Course {
  reaches: Reach[];
  falls: Fall[];
}

interface Sample {
  x: number;
  z: number;
  dx: number;
  dz: number;
  half: number;
  /** Ground, and whether its height was given. */
  ground: number;
  fixed: boolean;
  level: number;
  road: number;
  hidden: boolean;
}

/** Follows the water of one stream over the land. `warn` hears about lines that would have to run uphill. */
export function followStream(def: StreamDef, seed: number, terrain: Pick<TerrainQuery, 'heightAt'>, path: RoadPath | null, warn: (text: string) => void): Course {
  const channel = def.kind === 'channel';
  const flow = def.flow ?? 1;
  const random = createRandom(seed * 7919 + 13);
  const samples = drape(def, terrain, path);
  if (samples.length < 3) return { reaches: [], falls: [] };
  settle(samples, channel, warn);

  const cuts = findFalls(samples, channel);
  if (!channel) stepPools(samples, cuts, random);

  const falls: Fall[] = [];
  const reaches: Reach[] = [];
  let time = random() * 50;
  let way = 0;
  let from = 0;
  let pool = 0;
  /** Rows from `from` to `to`; `pool` metres of still water lie at the foot of the last fall. */
  const run = (to: number): void => {
    let rows: Row[] = [];
    const flush = (): void => {
      if (rows.length > 1) reaches.push({ rows, channel, flow });
      rows = [];
    };
    for (let i = from; i <= to; i++) {
      const a = samples[Math.max(from, i - 3)];
      const b = samples[Math.min(to, i + 3)];
      const p = samples[i];
      const slope = Math.max(0, a.level - b.level) / Math.max(DS, Math.hypot(b.x - a.x, b.z - a.z));
      const speed = channel ? 0.5 + 1.6 * Math.sqrt(slope) : Math.min(6, 0.35 + 4.2 * Math.sqrt(slope));
      if (p.hidden) flush();
      else {
        const near = (i - from) * DS;
        // A plunge pool is round: it opens behind the foot of the fall and closes where the water leaves it.
        const round = pool > 0 ? Math.sqrt(Math.max(0, 1 - (near / pool - 0.45) ** 2)) * pool : 0;
        const churned = pool > 0 ? Math.exp(-Math.max(0, near - pool * 0.3) / (pool * 0.9)) : channel && from > 0 ? Math.exp(-near / 0.5) : 0;
        if (pool > 0 && i === from) {
          for (const back of [0.52, 0.4, 0.2]) {
            const wide = Math.sqrt(1 - (back + 0.45) ** 2) * pool;
            rows.push({ x: p.x - p.dx * back * pool, y: p.level, z: p.z - p.dz * back * pool, dx: p.dx, dz: p.dz, half: wide, s: way - back * pool, time, speed: 1.5, white: 0.95, road: p.road });
          }
        }
        rows.push({
          x: p.x, y: p.level, z: p.z, dx: p.dx, dz: p.dz, half: Math.max(p.half, round), s: way, time, speed: Math.max(speed, churned * 1.5),
          white: Math.min(1, Math.max(channel ? slope * 1.6 : smooth(0.05, 0.42, slope), churned * 0.95)), road: p.road,
        });
      }
      time += DS / speed;
      way += DS * Math.hypot(1, slope);
    }
    flush();
  };
  for (const [lip, foot] of cuts) {
    run(lip);
    if (samples[lip].hidden) {
      from = foot;
      pool = 0;
      continue;
    }
    const fall = drop(samples, lip, foot, def, flow, channel);
    falls.push(fall);
    from = foot;
    pool = channel ? 0 : Math.min(9, 0.5 + fall.foot * 0.42 + 0.35 * Math.sqrt(fall.height));
  }
  run(samples.length - 1);
  return { reaches, falls };
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The rounded line, moved to the lowest ground beside it, with a sample every DS metres. */
function drape(def: StreamDef, terrain: Pick<TerrainQuery, 'heightAt'>, path: RoadPath | null): Sample[] {
  const channel = def.kind === 'channel';
  const { course } = def;
  const usual = def.width ?? (channel ? 0.6 : 3);
  const at = (i: number): StreamPoint => course[Math.max(0, Math.min(course.length - 1, i))];
  const samples: Sample[] = [];
  const push = (x: number, z: number, width: number, y: number | undefined): void => {
    const last = samples[samples.length - 1];
    // Two points above each other: the step between them happens within one sample.
    if (last && Math.hypot(x - last.x, z - last.z) < DS * 0.6 && Math.abs((y ?? last.ground) - last.ground) < 0.05) return;
    samples.push({ x, z, dx: 0, dz: 1, half: width / 2, ground: y ?? 0, fixed: y !== undefined, level: 0, road: Infinity, hidden: false });
  };
  for (let i = 0; i < course.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const parts = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / DS));
    for (let k = 0; k < parts; k++) {
      const t = k / parts;
      const spline = (n: 0 | 1): number => b[n] + 0.5 * t * (c[n] - a[n] + t * (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n] + t * (3 * (b[n] - c[n]) + d[n] - a[n])));
      const y = b[3] !== undefined && c[3] !== undefined ? b[3] + (c[3] - b[3]) * t : k === 0 ? b[3] : undefined;
      push(spline(0), spline(1), (b[2] ?? usual) + ((c[2] ?? usual) - (b[2] ?? usual)) * t, y);
    }
  }
  const end = at(course.length - 1);
  push(end[0], end[1], end[2] ?? usual, end[3]);

  const direct = (): void => samples.forEach((p, i) => {
    const a = samples[Math.max(0, i - 2)];
    const b = samples[Math.min(samples.length - 1, i + 2)];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    if (l < 1e-3) return;
    p.dx = (b.x - a.x) / l;
    p.dz = (b.z - a.z) / l;
  });
  direct();

  const seek = def.seek ?? (channel ? 0 : 4);
  if (seek > 0) {
    const shift = samples.map((p) => {
      if (p.fixed) return 0;
      let best = Infinity;
      let to = 0;
      for (let k = -4; k <= 4; k++) {
        const o = (k / 4) * seek;
        // A little loss for leaving the line, so that even ground does not pull it about.
        const y = terrain.heightAt(p.x - p.dz * o, p.z + p.dx * o) + Math.abs(o) * 0.03;
        if (y < best) {
          best = y;
          to = o;
        }
      }
      return to;
    });
    const wide = Math.max(4, Math.round((seek * 2.5) / DS));
    const even = blur(blur(shift, wide), wide);
    samples.forEach((p, i) => {
      if (p.fixed) return;
      const ease = Math.min(1, i / wide, (samples.length - 1 - i) / wide);
      p.x -= p.dz * even[i] * ease;
      p.z += p.dx * even[i] * ease;
    });
    direct();
  }
  for (const p of samples) {
    const near = path?.nearest(p.x, p.z, 420) ?? null;
    if (near) {
      p.road = Math.abs(near.d) < near.dist + 1 ? near.dist : Math.abs(near.d);
      const q = path!.sampleAt(near.s);
      p.hidden = Math.abs(near.d) < (near.d < 0 ? q.halfLeft : q.halfRight) + path!.def.shoulder + 0.7 && near.dist < 30;
      // Under a bridge the water stays in the open.
      if (p.hidden && path!.def.bridges?.some((b) => near.s >= b.from && near.s <= b.to)) p.hidden = false;
    }
    if (!p.fixed) {
      const o = p.half * 0.55;
      p.ground = Math.max(terrain.heightAt(p.x, p.z), (terrain.heightAt(p.x - p.dz * o, p.z + p.dx * o) + terrain.heightAt(p.x + p.dz * o, p.z - p.dx * o)) / 2);
    }
  }
  // Under the road the water runs in a pipe, whatever the height of the road says.
  for (let i = 0; i < samples.length; i++) {
    if (!samples[i].hidden) continue;
    let j = i;
    while (j < samples.length - 1 && samples[j].hidden) j++;
    const y0 = samples[Math.max(0, i - 1)].ground;
    const y1 = samples[j].hidden ? y0 : samples[j].ground;
    for (let k = i; k < j; k++) samples[k].ground = Math.min(y0, y0 + ((y1 - y0) * (k - i + 1)) / (j - i + 1));
    i = j;
  }
  return samples;
}

function blur(values: number[], reach: number): number[] {
  const out = new Array<number>(values.length);
  let sum = 0;
  let count = 0;
  let a = 0;
  let b = 0;
  for (let i = 0; i < values.length; i++) {
    while (b < values.length && b <= i + reach) {
      sum += values[b++];
      count++;
    }
    while (a < i - reach) {
      sum -= values[a++];
      count--;
    }
    out[i] = sum / count;
  }
  return out;
}

/** Height of the water: it cuts through small bumps, stands behind larger ones, and never runs uphill. */
function settle(samples: Sample[], channel: boolean, warn: (text: string) => void): void {
  const cut = channel ? 0.25 : 0.5;
  const n = samples.length;
  const level = samples.map((p) => p.ground);
  for (let i = 1; i < n; i++) level[i] = Math.max(Math.min(level[i - 1], level[i]), samples[i].ground - cut);
  for (let i = n - 2; i >= 0; i--) level[i] = Math.max(level[i], level[i + 1]);
  let worst = 0;
  let where = 0;
  samples.forEach((p, i) => {
    p.level = level[i] + (channel ? 0.03 : 0.06);
    if (level[i] - p.ground > worst && !p.hidden) {
      worst = level[i] - p.ground;
      where = i;
    }
  });
  if (worst > 1.5) warn(`the line climbs: the water would stand ${worst.toFixed(1)} m deep at ${samples[where].x.toFixed(0)}, ${samples[where].z.toFixed(0)}`);
}

/** Stretches where the ground drops away: index of the lip and of the foot. */
function findFalls(samples: Sample[], channel: boolean): [number, number][] {
  const least = channel ? 0.35 : 1.1;
  const cuts: [number, number][] = [];
  const steep = (i: number): boolean => {
    const a = samples[i];
    const b = samples[i + 1];
    return a.level - b.level > 1.25 * Math.max(0.05, Math.hypot(b.x - a.x, b.z - a.z));
  };
  for (let i = 0; i < samples.length - 1; i++) {
    if (!steep(i)) continue;
    let j = i + 1;
    // A narrow ledge on the way does not end the fall.
    for (let gap = 0, k = j; k < samples.length - 1 && gap < 5; k++) {
      if (steep(k)) {
        j = k + 1;
        gap = 0;
      } else gap++;
    }
    if (samples[i].level - samples[j].level >= least) cuts.push([i, j]);
    i = j;
  }
  return cuts;
}

/** A mountain brook goes down in steps: a small cascade, a pool, a small cascade. */
function stepPools(samples: Sample[], cuts: [number, number][], random: () => number): void {
  const n = samples.length;
  const level = samples.map((p) => p.level);
  const blocked = new Uint8Array(n);
  for (const [a, b] of cuts) blocked.fill(1, Math.max(0, a), Math.min(n, b + 1));
  for (let i = 0; i < n; ) {
    if (blocked[i]) {
      i++;
      continue;
    }
    // The steeper, the closer the steps.
    let j = i + 2;
    const width = samples[i].half * 2;
    const drop = 0.22 + 0.5 * random() + width * 0.04;
    while (j < n - 1 && !blocked[j] && level[i] - level[j] < drop && (j - i) * DS < width * (3.5 + 5 * random())) j++;
    const fallen = level[i] - level[j];
    const slope = fallen / ((j - i) * DS);
    if (slope > 0.035 && slope < 0.8) {
      // Two thirds of the way calm, then down.
      const lip = 0.45 + 0.25 * random();
      for (let k = i; k <= j; k++) {
        const t = (k - i) / (j - i);
        const stepped = t < lip ? 0.12 * (t / lip) : 0.12 + 0.88 * smooth(0, 1, (t - lip) / (1 - lip));
        samples[k].level = level[i] - fallen * (stepped * 0.8 + t * 0.2);
        samples[k].half *= 1 + 0.22 * (1 - smooth(lip * 0.6, lip * 1.1, t)) - 0.18 * smooth(lip * 0.9, 1, t) * (1 - smooth(0.92, 1, t));
      }
    }
    i = Math.max(j, i + 1);
  }
}

/** The way of the water down one fall: it flies while nothing is below it, and slides where it meets the rock. */
function drop(samples: Sample[], lip: number, foot: number, def: StreamDef, flow: number, channel: boolean): Fall {
  const top = samples[lip];
  const end = samples[foot];
  const height = top.level - end.level;
  const run: [number, number][] = [];
  let way = 0;
  for (let i = lip; i <= foot; i++) {
    if (i > lip) way += Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z);
    run.push([way, samples[i].level]);
  }
  const base = Math.max(0.05, way);
  /** The rock as a profile: metres out from the lip against height. */
  const rockAt = (y: number): number => {
    for (let i = 1; i < run.length; i++) if (run[i][1] <= y) return run[i - 1][0] + ((run[i][0] - run[i - 1][0]) * (run[i - 1][1] - y)) / Math.max(1e-6, run[i - 1][1] - run[i][1]);
    return base;
  };
  const place = (out: number): [number, number] => {
    let left = out;
    for (let i = lip; i < foot; i++) {
      const l = Math.hypot(samples[i + 1].x - samples[i].x, samples[i + 1].z - samples[i].z);
      if (left <= l) return [samples[i].x + ((samples[i + 1].x - samples[i].x) * left) / (l || 1), samples[i].z + ((samples[i + 1].z - samples[i].z) * left) / (l || 1)];
      left -= l;
    }
    return [end.x + end.dx * left, end.z + end.dz * left];
  };

  const width = top.half * 2;
  const count = height > 25 ? 44 : height > 8 ? 30 : height > 3 ? 14 : 6;
  // Metres the film of water stands off the rock.
  const skin = channel ? 0.05 : 0.12 + 0.02 * Math.min(width, 8);
  const track: { out: number; y: number; speed: number; way: number }[] = [];
  let out = 0;
  let y = top.level;
  let vx = channel ? 0.55 : 0.9 + 0.28 * Math.sqrt(width);
  let vy = 0;
  let gone = 0;
  const dt = Math.min(0.02, 0.4 / (count + 4));
  for (let guard = 0; guard < 20000 && y > end.level; guard++) {
    track.push({ out, y, speed: Math.hypot(vx, vy), way: gone });
    const v = Math.hypot(vx, vy);
    const drag = (GRAVITY * v) / (TERMINAL * TERMINAL);
    vy -= (GRAVITY + drag * vy) * dt;
    vx -= drag * vx * dt;
    let nextOut = out + vx * dt;
    const nextY = Math.max(end.level, y + vy * dt);
    const rock = rockAt(nextY) + skin;
    if (nextOut < rock) {
      // It meets the rock and is thrown forward; some of the speed goes into spray.
      vx = Math.max(vx * 0.6, (rock - out) / dt);
      vx = Math.min(vx, -vy * 0.9 + 1.2);
      vy *= 1 - 1.1 * dt;
      nextOut = rock;
    }
    gone += Math.hypot(nextOut - out, nextY - y);
    out = nextOut;
    y = nextY;
  }
  track.push({ out, y: end.level, speed: Math.hypot(vx, vy), way: gone });

  const rows: FallRow[] = [];
  for (let i = 0, k = 0; i <= count; i++) {
    const want = (i / count) * gone;
    while (k < track.length - 2 && track[k + 1].way < want) k++;
    const a = track[k];
    const b = track[k + 1];
    const t = Math.min(1, Math.max(0, (want - a.way) / Math.max(1e-6, b.way - a.way)));
    const [o, h] = [a.out + (b.out - a.out) * t, a.y + (b.y - a.y) * t];
    const [x, z] = place(o);
    const [rockX, rockZ] = place(Math.min(o, rockAt(h)));
    rows.push({ x, y: h, z, rockX, rockY: h, rockZ, way: want, speed: a.speed + (b.speed - a.speed) * t });
  }
  const first = rows[0];
  const last = rows[rows.length - 1];
  const l = Math.hypot(last.x - first.x, last.z - first.z);
  const big = height > 8;
  return {
    rows, height, length: gone, lip: width, foot: width * (big ? (def.fall?.spread ?? 1.5) : channel ? 1.1 : 1.25), flow, channel,
    dx: l > 0.3 ? (last.x - first.x) / l : top.dx, dz: l > 0.3 ? (last.z - first.z) / l : top.dz,
    ledges: big ? (def.fall?.ledges ?? Math.round(height / 11)) : 0, mist: def.fall?.mist ?? 1, road: Math.min(top.road, end.road),
  };
}
