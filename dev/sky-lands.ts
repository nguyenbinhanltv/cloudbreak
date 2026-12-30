/**
 * Stand-in landscapes for dev/sky.html, one for each kind of place. A road runs north along x = 0; none of this is a real
 * track, it only gives the light something to fall on.
 */
export interface Land {
  /** Height of the road. */
  road: number;
  /** Water at y = 0. */
  water: boolean;
  /** Trees beside the road, 0..1. */
  trees: number;
  height(x: number, z: number): number;
  /** Colour of the ground, linear. `steep` is 0 on level ground, 1 on a wall; `m` is a patchy noise 0..1. */
  color(y: number, steep: number, m: number): [number, number, number];
}

const hash = (x: number, y: number): number => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
export const noise = (x: number, y: number): number => {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
};
/** Ridged: sharp crests, 0..1. */
export const ridged = (x: number, y: number, octaves = 6): number => {
  let s = 0, a = 0.5;
  for (let k = 0; k < octaves; k++) { s += a * (1 - Math.abs(noise(x, y) * 2 - 1)); x = x * 2.03 + 17; y = y * 2.03 + 5; a *= 0.5; }
  return s;
};
const step = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const blend = (a: readonly number[], b: readonly number[], t: number): [number, number, number] => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
/** Flattens the land into a shelf for the road. */
const shelf = (h: number, x: number, road: number): number => (Math.abs(x) < 8 ? road - 0.4 : mix(road - 0.4, h, step(8, 60, Math.abs(x))));

const FOREST = [0.03, 0.055, 0.02], ROCK = [0.17, 0.165, 0.155];

export const LANDS: Record<string, Land> = {
  /** A mountain chain with deep valleys on both sides: the road 100 m above a sea of clouds at 210, dipping to it at z = -1500. */
  ridge: {
    road: 310, water: false, trees: 0.5,
    height(x, z) {
      // The main chain runs along the road on its left; in the open country in the east only single peaks stand.
      const chain = 1500 * step(0.35, 1.0, ridged(x / 3300 + 0.7, z / 3900 + 2.2)) * step(500, 2600, -x);
      const peaks = 1250 * step(0.66, 1.0, ridged(x / 3700 + 3.3, z / 3300 + 7.1)) * step(1200, 3200, x);
      const foot = 170 * ridged(x / 1300 + 1, z / 1300, 4);
      const near = Math.exp(-((x / 900) ** 2) - (Math.max(0, Math.abs(z + 700) - 1500) / 900) ** 2);
      const flank = x > 0 ? 310 - x * 0.62 + 40 * (ridged(x / 240, z / 240) - 0.6) * step(20, 120, x) : 310 - x * 0.55 + 90 * (ridged(x / 330, z / 330) - 0.6) * step(20, 160, -x);
      const dip = 106 * step(-1100, -1450, z) * step(-1950, -1650, z);
      return shelf(Math.max(4, mix(Math.max(chain, peaks) + foot - 60, flank, near)) - dip * Math.exp(-((x / 260) ** 2)), x, 310 - dip);
    },
    color: (_y, steep, m) => blend(blend(FOREST, [0.075, 0.1, 0.03], Math.max(0, m - 0.35) * 1.5), ROCK, step(0.42, 0.62, steep)),
  },
  /** A river 600 m below the road in a limestone canyon, towers above. */
  canyon: {
    road: 620, water: true, trees: 0.08,
    height(x, z) {
      const river = 520 + 260 * Math.sin(z / 1100) + 90 * Math.sin(z / 420 + 1);
      const from = Math.abs(x - river);
      const wall = 1120 * step(30, 900, from) ** 0.8 * (0.62 + 0.55 * ridged(x / 700 + 9, z / 700));
      const towers = 520 * step(0.62, 0.95, ridged(x / 1500 + 3, z / 1500, 5)) * step(600, 1600, from);
      const h = wall + towers + 120 * (ridged(x / 170, z / 170, 4) - 0.6) * step(60, 400, from) - 6;
      return shelf(x < 0 ? Math.max(h, 620 - x * 0.9) + 60 * ridged(x / 140, z / 140) * step(10, 120, -x) : Math.min(h, 620 - (x - 8) * 0.9), x, 620);
    },
    color: (y, steep, m) => blend(blend([0.075, 0.095, 0.035], [0.13, 0.12, 0.06], m), blend([0.2, 0.2, 0.2], [0.26, 0.245, 0.215], step(300, 900, y)), step(0.3, 0.5, steep)),
  },
  /** A broad valley of rice under blue ranges. */
  valley: {
    road: 60, water: false, trees: 0.12,
    height(x, z) {
      const centre = 700 + 300 * Math.sin(z / 1500);
      const side = step(500, 3600, Math.abs(x - centre));
      let h = 20 + side * (240 + 1100 * ridged(x / 2600 + 5, z / 2600 + 1)) + 130 * ridged(x / 620, z / 620, 4) * step(200, 1500, Math.abs(x - centre));
      // Terraces with flat steps of 2.6 m up to 400 m.
      if (h < 400) { const t = h / 2.6; h = (Math.floor(t) + step(0.72, 1, t - Math.floor(t))) * 2.6; }
      return shelf(x < 0 ? Math.max(h, 60 - x * 0.16) : Math.min(h, Math.max(18, 60 - x * 0.12)), x, 60);
    },
    color: (y, steep, m) => (y < 400 ? blend([0.36, 0.25, 0.045], [0.2, 0.22, 0.05], step(0.4, 0.7, m)) : blend(FOREST, [0.06, 0.09, 0.03], m)),
  },
  /** A bay of clear water under granite hills with dry scrub. */
  bay: {
    road: 70, water: true, trees: 0.25,
    height(x, z) {
      const coast = 330 + 210 * Math.sin(z / 700) + 80 * Math.sin(z / 260 + 1);
      const hills = 70 - x * 0.12 + step(60, 2600, -x) * 620 * ridged(x / 1500 + 2, z / 1500) + 40 * ridged(x / 220, z / 220) * step(20, 150, -x);
      const cape = 300 * Math.exp(-((x - 1900) ** 2) / 7e5 - ((z + 3600) ** 2) / 1.1e6) * (0.5 + ridged(x / 600, z / 600));
      return shelf(Math.max(x < 0 ? hills : 70 - 74 * (x / coast) ** 0.8, cape - 14, -14), x, 70);
    },
    color: (y, steep, m) => (y < 2.5 ? [0.6, 0.54, 0.42] : blend(blend([0.13, 0.12, 0.05], [0.25, 0.19, 0.1], m), [0.36, 0.27, 0.18], step(0.35, 0.55, steep))),
  },
  /** The edge of a highland: pine slopes on the left, the dry plain far below on the right. */
  plain: {
    road: 420, water: false, trees: 1,
    height(x, z) {
      const edge = 2300 + 400 * Math.sin(z / 1700);
      const slope = x > 0 ? 420 * (1 - step(0, edge, x)) + 90 * ridged(x / 420, z / 420) * step(60, 500, x) * (1 - step(edge * 0.6, edge, x)) : 420 - x * 0.42 + 200 * (ridged(x / 700, z / 700) - 0.4) * step(40, 400, -x);
      const hills = 420 * step(0.72, 0.98, ridged(x / 2100 + 8, z / 2100, 5)) * step(3200, 5200, x);
      return shelf(Math.min(1150, slope) + hills, x, 420);
    },
    color: (y, steep, m) => (y < 30 ? blend([0.16, 0.14, 0.05], [0.1, 0.12, 0.04], step(0.4, 0.7, m)) : blend(blend([0.035, 0.05, 0.02], [0.1, 0.065, 0.03], m * 0.6), ROCK, step(0.5, 0.7, steep))),
  },
};
