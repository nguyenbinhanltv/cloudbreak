import { airDrag, GRAVITY, roadPull, tyreGrip, type VehicleSpec } from '../config/VehicleConfig';
import type { RoadPath } from '../world/RoadPath';

/** Spacing of the finest grid, metres. */
const STEP = 3;
/** Distance kept between the side of the car and the edge of the asphalt, metres. */
const EDGE = 0.3;
/** Metres before a ramp over which its lane closes for cars that do not jump. */
const RAMP_FUNNEL = 170;
/** Faster than any car, m/s. */
const NO_LIMIT = 80;

/** How much of the car a driver dares to use. 1 = everything it has. */
export interface Commitment {
  /** Share of the cornering grip, and a local factor on it (a drifted bend can take more). */
  corner: number;
  cornerAt?: (s: number) => number;
  /** Share of the braking power. */
  brake: number;
}

const known = new WeakMap<RoadPath, { spec: VehicleSpec; soak: number; line: RacingLine }[]>();

/** The line of a car on a road in this weather. It never changes, so every race after the first one finds it done. */
export function lineOf(path: RoadPath, spec: VehicleSpec, soak = 1): RacingLine {
  let lines = known.get(path);
  if (!lines) known.set(path, (lines = []));
  const found = lines.find((l) => l.spec === spec && l.soak === soak);
  if (found) return found.line;
  const line = new RacingLine(path, spec, soak);
  // Of a car that is tuned in the garage only the latest line is kept.
  if (spec.stock) known.set(path, (lines = lines.filter((l) => !l.spec.stock || l.spec === spec)));
  lines.push({ spec, soak, line });
  return line;
}

/**
 * The quick way along a road, worked out once: the offset that bends least within the asphalt (outside, apex, outside
 * falls out of that by itself), and the speed a car can carry along it with its real grip, engine and brakes.
 */
export class RacingLine {
  private readonly count: number;
  private readonly offset: Float64Array;
  /** Room for the reference point of the car: left and right limit of `offset`. */
  private readonly lo: Float64Array;
  private readonly hi: Float64Array;
  /** Curvature of the line itself, 1/m, positive = left. */
  private readonly bend: Float64Array;
  private readonly speeds: Float64Array;
  private readonly s0: number;

  constructor(
    private readonly path: RoadPath,
    private readonly spec: VehicleSpec,
    /** Wetness of the day, see soakOf(). */
    private readonly soak = 1,
  ) {
    this.s0 = path.sMin;
    this.count = Math.floor((path.sMax - path.sMin) / STEP) + 1;
    this.lo = new Float64Array(this.count);
    this.hi = new Float64Array(this.count);
    for (let i = 0; i < this.count; i++) this.measureRoom(i);
    this.offset = this.solve();
    this.bend = this.measure();
    this.speeds = this.accelerate(this.limits({ corner: 1, brake: 1 }));
  }

  /** Metres to the right of the centreline. */
  offsetAt(s: number): number {
    return this.read(this.offset, s);
  }

  /** What a perfect driver reaches here, m/s. */
  speedAt(s: number): number {
    return this.read(this.speeds, s);
  }

  curvatureAt(s: number): number {
    return this.read(this.bend, s);
  }

  /**
   * The nearest offset to `d` that keeps the car on the road and off a ramp's sides. The limit is the edge of the
   * asphalt plus `verge` metres of the shoulder; with `soft` a path eases onto it over that many metres.
   */
  clampOffset(s: number, d: number, verge = 0, soft = 0): number {
    const u = Math.min(this.count - 1.001, Math.max(0, (s - this.s0) / STEP));
    const i = Math.floor(u);
    for (const r of this.path.def.ramps) if (s > r.from - RAMP_FUNNEL && s < r.to + 6) verge = 0;
    const lo = this.lo[i] + (this.lo[i + 1] - this.lo[i]) * (u - i) - verge;
    const hi = this.hi[i] + (this.hi[i + 1] - this.hi[i]) * (u - i) + verge;
    const over = d - hi + soft;
    if (over > 0) return over < 2 * soft ? d - (over * over) / (4 * soft) : hi;
    const under = lo + soft - d;
    if (under > 0) return under < 2 * soft ? d + (under * under) / (4 * soft) : lo;
    return d;
  }

  /** Smooth lookup in one of the arrays of this line. */
  read(values: Float64Array, s: number): number {
    const u = Math.min(this.count - 1.001, Math.max(0, (s - this.s0) / STEP));
    const i = Math.floor(u);
    const t = u - i;
    const a = values[Math.max(0, i - 1)];
    const b = values[i];
    const c = values[i + 1];
    const d = values[Math.min(this.count - 1, i + 2)];
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  }

  /** Highest speed at every station that still makes the next bends, for a driver who uses this much of the car. */
  limits({ corner, cornerAt, brake }: Commitment): Float64Array {
    const { path, count } = this;
    const { engine, brakes, grip } = this.spec.tuning;
    const drag = airDrag(engine);
    const v2 = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      const s = this.s0 + i * STEP;
      const k = Math.abs(this.bend[i]);
      const share = corner * (cornerAt?.(s) ?? 1);
      const lean = GRAVITY * Math.tan(path.lookup(path.bank, s)) * Math.sign(this.bend[i]);
      // Downforce and crests make the grip depend on the speed that is looked for.
      let v = 45;
      for (let n = 0; n < 12; n++) v = (v + Math.min(NO_LIMIT, Math.sqrt((share * (this.gripAt(s, v) + lean)) / Math.max(k, 1e-6)))) / 2;
      v2[i] = v * v;
    }
    // The road ends: be able to stop before it does.
    for (let i = count - 1; this.s0 + i * STEP > path.sMax - 24; i--) v2[i] = 0;
    for (let i = count - 2; i >= 0; i--) {
      const s = this.s0 + i * STEP;
      const rest = Math.sqrt(1 - (grip.brakeShare * this.use(Math.sqrt(v2[i]), i)) ** 2);
      const slow = brake * rest * (brakes.decel + (brakes.downforce * v2[i + 1]) / engine.topSpeed ** 2);
      const a = slow + drag * v2[i + 1] + engine.rolling + GRAVITY * path.lookup(path.grade, s);
      v2[i] = Math.min(v2[i], v2[i + 1] + 2 * a * STEP * this.stretch(s));
    }
    return v2.map(Math.sqrt);
  }

  /** What the engine makes of a limit profile from a standing start at s = 0, without boost. */
  private accelerate(limits: Float64Array): Float64Array {
    const { path, count } = this;
    const { engine, grip } = this.spec.tuning;
    const drag = airDrag(engine);
    const v = limits.slice();
    for (let i = 0; i < count - 1; i++) {
      const s = this.s0 + i * STEP;
      if (s <= 0) v[i] = 0;
      const pull = Math.min(engine.launch, engine.power / Math.max(v[i], 1)) * 0.97;
      const loss = drag * v[i] ** 2 + engine.rolling + GRAVITY * path.lookup(path.grade, s) + grip.scrub * this.use(v[i], i) ** 3;
      v[i + 1] = Math.min(v[i + 1], Math.sqrt(Math.max(4, v[i] ** 2 + 2 * (pull - loss) * STEP * this.stretch(s))));
    }
    return v;
  }

  /** What the tyres hold at a station at speed `v`, with the car light over crests and heavy in dips. */
  private gripAt(s: number, v: number): number {
    const { path } = this;
    const { tuning } = this.spec;
    const crest = (path.lookup(path.grade, s + 2) - path.lookup(path.grade, s - 2)) / 4;
    const load = Math.max(0, 1 + (v * v * crest) / roadPull(tuning, v));
    return tyreGrip(tuning, v, Math.min(1, path.lookup(path.wetness, s) * this.soak), load, path.lookup(path.snow, s));
  }

  /** Share of the cornering grip that a speed takes at a grid point, at most 1. */
  private use(v: number, i: number): number {
    return Math.min(1, (v * v * Math.abs(this.bend[i])) / this.gripAt(this.s0 + i * STEP, v));
  }

  /** Metres along the line per metre along the centreline. */
  private stretch(s: number): number {
    const slope = (this.offsetAt(s + 1) - this.offsetAt(s - 1)) / 2;
    return Math.hypot(1 + this.path.curvatureAt(s) * this.offsetAt(s), slope);
  }

  private measureRoom(i: number): void {
    const { path } = this;
    const s = this.s0 + i * STEP;
    const keep = this.spec.dims.width / 2 + EDGE;
    let lo = -path.lookup(path.halfLeft, s) + keep;
    let hi = path.lookup(path.halfRight, s) - keep;
    for (const r of path.def.ramps) {
      if (s < r.from - RAMP_FUNNEL || s > r.to + 6) continue;
      // Past the ramp on its wider side; the other lane closes over a long distance.
      const shut = Math.min(1, (s - r.from + RAMP_FUNNEL) / (RAMP_FUNNEL - 25));
      const left = r.dMin - r.flare - keep - 0.4;
      const right = r.dMax + r.flare + keep + 0.4;
      if (left - lo > hi - right) hi += (Math.min(hi, left) - hi) * shut;
      else lo += (Math.max(lo, right) - lo) * shut;
    }
    this.lo[i] = lo;
    this.hi[i] = hi;
  }

  /**
   * Minimises the squared curvature with a projected Gauss-Seidel sweep, from a coarse grid to the fine one so that
   * whole bends are settled before the details.
   */
  private solve(): Float64Array {
    const { path } = this;
    let d: Float64Array = new Float64Array(2);
    let from = 0;
    for (let h = STEP * 16; h >= STEP; h /= 2) {
      const n = Math.floor(((this.count - 1) * STEP) / h) + 1;
      const next = new Float64Array(n);
      const lo = new Float64Array(n);
      const hi = new Float64Array(n);
      const k = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const fine = Math.round((i * h) / STEP);
        lo[i] = this.lo[fine];
        hi[i] = this.hi[fine];
        k[i] = path.curvatureAt(this.s0 + i * h);
        if (from > 0) {
          const u = Math.min(d.length - 1.001, (i * h) / from);
          const j = Math.floor(u);
          next[i] = d[j] + (d[j + 1] - d[j]) * (u - j);
        }
      }
      this.relax(next, k, lo, hi, h, 360);
      d = next;
      from = h;
    }
    return d;
  }

  private relax(d: Float64Array, k: Float64Array, lo: Float64Array, hi: Float64Array, h: number, sweeps: number): void {
    const n = d.length;
    const h2 = h * h;
    /** Small price on length, so that straights stay straight. */
    const taut = 2e-6;
    const weight = new Float64Array(n);
    const wish = new Float64Array(n);
    const off = (i: number): number => (d[i - 1] - 2 * d[i] + d[i + 1]) / h2 - wish[i];
    for (let sweep = 0; sweep < sweeps; sweep++) {
      if (sweep % 24 === 0) {
        // The curvature of an offset path is k / q - d'' / q², with q = 1 + k d.
        for (let i = 0; i < n; i++) {
          const q = Math.max(0.3, 1 + k[i] * d[i]);
          wish[i] = k[i] * q;
          weight[i] = 1 / (q * q * q);
        }
      }
      for (let i = 1; i < n - 1; i++) {
        const a = i > 1 ? weight[i - 1] : 0;
        const c = i < n - 2 ? weight[i + 1] : 0;
        let slope = -2 * weight[i] * off(i) + taut * h2 * (2 * d[i] - d[i - 1] - d[i + 1]);
        if (a) slope += a * off(i - 1);
        if (c) slope += c * off(i + 1);
        const stiff = (4 * weight[i] + a + c) / h2 + 2 * taut * h2;
        d[i] = Math.min(hi[i], Math.max(lo[i], d[i] - (1.5 * slope) / stiff));
      }
      d[0] = d[1];
      d[n - 1] = d[n - 2];
    }
  }

  private measure(): Float64Array {
    const { path, offset: d, count: n } = this;
    const raw = new Float64Array(n);
    for (let i = 1; i < n - 1; i++) {
      const s = this.s0 + i * STEP;
      const k = path.curvatureAt(s);
      const slope = (d[i + 1] - d[i - 1]) / (2 * STEP);
      const twist = (d[i + 1] - 2 * d[i] + d[i - 1]) / (STEP * STEP);
      const q = 1 + k * d[i];
      const change = (path.curvatureAt(s + 1) - path.curvatureAt(s - 1)) / 2;
      raw[i] = (q * (k * q - twist) + slope * (change * d[i] + 2 * k * slope)) / Math.hypot(q, slope) ** 3;
    }
    // Two light passes take out the grid noise.
    for (let pass = 0; pass < 2; pass++) {
      let last = raw[0];
      for (let i = 1; i < n - 1; i++) {
        const v = 0.25 * last + 0.5 * raw[i] + 0.25 * raw[i + 1];
        last = raw[i];
        raw[i] = v;
      }
    }
    return raw;
  }
}
