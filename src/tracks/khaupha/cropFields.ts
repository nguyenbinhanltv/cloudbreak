/**
 * Fills a field with patches of crop. Rows follow the edge of the terrace, as people plant them: the first row runs along
 * the bund, the next one beside it, until the field is full.
 */

/** What stands on a field in the last days of September. */
export type Crop = 'gold' | 'half' | 'green' | 'cut';
export type Ground2 = readonly [x: number, z: number];

export interface CropField {
  crop: Crop;
  /** Outline of the planted bed (inside the bund), metres x, z, either way round. */
  outline: readonly Ground2[];
  /** Height of the soil: a level field has one, anything else asks. */
  y: number | ((x: number, z: number) => number);
  /** The line the rows run along, normally the bund on the valley side. Without it: the longest straight part of the outline. A number is an angle: rows run along (cos, sin) in (x, z). */
  rows?: readonly Ground2[] | number;
  /** Sheaves standing on a cut field. Default: a third of the cut fields. */
  sheaves?: boolean;
  /** 0..1 how much of the hillside's shade lies on it. Default 1, full sun. */
  sun?: number;
  /** Any number: the same one plants the same field again. */
  seed?: number;
}

/** Side of a patch, metres. */
export const PATCH = 1.2;

export interface CropPatch {
  x: number;
  y: number;
  z: number;
  /** Radians round the vertical, as in the plant table. */
  yaw: number;
  /** Side of the patch as a share of 1.2 m; the crop keeps its height. */
  size: number;
}

export const inside = (outline: readonly Ground2[], x: number, z: number): boolean => {
  let odd = false;
  for (let i = 0, k = outline.length - 1; i < outline.length; k = i++) {
    const [ax, az] = outline[i];
    const [bx, bz] = outline[k];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) odd = !odd;
  }
  return odd;
};

export const edgeDistance = (outline: readonly Ground2[], x: number, z: number): number => {
  let best = Infinity;
  for (let i = 0, k = outline.length - 1; i < outline.length; k = i++) {
    const [ax, az] = outline[k];
    const bx = outline[i][0] - ax;
    const bz = outline[i][1] - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1)));
    best = Math.min(best, (x - ax - bx * t) ** 2 + (z - az - bz * t) ** 2);
  }
  return Math.sqrt(best);
};

/** The longest run of edges that turn less than 20 degrees from one to the next. */
function longestEdge(outline: readonly Ground2[]): Ground2[] {
  const n = outline.length;
  let best: Ground2[] = [outline[0], outline[1]];
  let most = 0;
  for (let from = 0; from < n; from++) {
    const run: Ground2[] = [outline[from], outline[(from + 1) % n]];
    let length = Math.hypot(run[1][0] - run[0][0], run[1][1] - run[0][1]);
    for (let i = from + 1; i < from + n - 1; i++) {
      const [a, b, c] = [outline[i - 1 < n ? i - 1 : i - 1 - n], outline[i % n], outline[(i + 1) % n]];
      const turn = Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])));
      if (turn > 0.35) break;
      run.push(c);
      length += Math.hypot(c[0] - b[0], c[1] - b[1]);
    }
    if (length > most) {
      most = length;
      best = run;
    }
  }
  return best;
}

/** Ears hang towards the east (+x) in every field: of the four ways a square patch fits into its row, the one that comes closest. */
export const eastward = (along: number): number => along - Math.round(along / (Math.PI / 2)) * (Math.PI / 2);

/**
 * All patches of a field. `margin`: metres that stay free along the edge. Rows are laid off the guiding line to both sides; where they
 * do not reach (a strip narrower than a row, behind a tight bend, in the tip of a field) patches that overlap their neighbours fill the rest.
 * `near`: only where this answers true; long terraces wind far out of sight.
 */
export function fillField(field: CropField, put: (patch: CropPatch) => void, margin = 0.08, near?: (x: number, z: number) => boolean): number {
  const { outline } = field;
  if (outline.length < 3) return 0;
  const high = typeof field.y === 'number' ? () => field.y as number : field.y;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of outline) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  const cell = 0.4;
  const w = Math.ceil((x1 - x0) / cell) + 1;
  const h = Math.ceil((z1 - z0) / cell) + 1;
  if (w * h > 4e6) throw new Error('A field of more than half a square kilometre');
  if (w * h > scratch.full.length) scratch = { full: new Uint8Array(w * h), rim: new Float32Array(w * h), edge: new Uint32Array(w * h) };
  /** What is planted already, in a grid of 0.4 m. */
  const full = scratch.full.fill(0, 0, w * h);
  /** Metres from the middle of a cell to the edge, up to a metre and a half; negative outside. */
  const rim = scratch.rim.fill(-9, 0, w * h);
  const nearest = scratch.edge;
  // Inside or outside, line by line.
  const cuts: number[] = [];
  for (let k = 0; k < h; k++) {
    crossings(outline, z0 + (k + 0.5) * cell, cuts);
    for (let c = 0; c + 1 < cuts.length; c += 2) {
      const to = Math.min(w - 1, Math.floor((cuts[c + 1] - x0) / cell - 0.5));
      for (let i = Math.max(0, Math.ceil((cuts[c] - x0) / cell - 0.5)); i <= to; i++) rim[k * w + i] = 9;
    }
  }
  const n = outline.length;
  const toEdge = (i: number, x: number, z: number): number => {
    const [ax, az] = outline[(i + n - 1) % n];
    const bx = outline[i][0] - ax;
    const bz = outline[i][1] - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1)));
    return Math.hypot(x - ax - bx * t, z - az - bz * t);
  };
  for (let i = 0; i < n; i++) {
    const [ax, az] = outline[(i + n - 1) % n];
    const [bx, bz] = outline[i];
    const i1 = Math.min(w - 1, Math.floor((Math.max(ax, bx) - x0 + 1.5) / cell));
    const k1 = Math.min(h - 1, Math.floor((Math.max(az, bz) - z0 + 1.5) / cell));
    for (let q = Math.max(0, Math.floor((Math.min(az, bz) - z0 - 1.5) / cell)); q <= k1; q++) {
      for (let c = Math.max(0, Math.floor((Math.min(ax, bx) - x0 - 1.5) / cell)); c <= i1; c++) {
        const at = q * w + c;
        const d = toEdge(i, x0 + (c + 0.5) * cell, z0 + (q + 0.5) * cell);
        if (d >= Math.abs(rim[at])) continue;
        rim[at] = rim[at] < 0 ? -d : d;
        nearest[at] = i;
      }
    }
  }
  // What is out of sight counts as planted, in squares of two metres: nothing below spends time on it.
  if (near) {
    for (let k = 0; k < h; k += 5) {
      for (let i = 0; i < w; i += 5) {
        let inside = false;
        for (let q = k; q < Math.min(h, k + 5) && !inside; q++) for (let c = i; c < Math.min(w, i + 5); c++) if (rim[q * w + c] > -1) { inside = true; break; }
        if (inside && near(x0 + (i + 2.5) * cell, z0 + (k + 2.5) * cell)) continue;
        for (let q = k; q < Math.min(h, k + 5); q++) full.fill(1, q * w + i, q * w + Math.min(w, i + 5));
      }
    }
  }
  /** Corners of a patch, a little inside: rows may touch and overlap a hand's breadth. */
  const free = (x: number, z: number, c: number, s: number, half: number): boolean => {
    for (const [a, b] of SPOTS) {
      const px = x + (c * a + s * b) * half;
      const pz = z + (c * b - s * a) * half;
      const i = Math.floor((px - x0) / cell);
      const k = Math.floor((pz - z0) / cell);
      if (i < 0 || k < 0 || i >= w || k >= h || full[k * w + i]) return false;
    }
    return true;
  };
  const mark = (x: number, z: number, c: number, s: number, half: number): void => {
    const reach = Math.ceil((half * 1.42) / cell);
    const ci = Math.floor((x - x0) / cell);
    const ck = Math.floor((z - z0) / cell);
    for (let k = Math.max(0, ck - reach); k <= Math.min(h - 1, ck + reach); k++) {
      for (let i = Math.max(0, ci - reach); i <= Math.min(w - 1, ci + reach); i++) {
        const dx = x0 + (i + 0.5) * cell - x;
        const dz = z0 + (k + 0.5) * cell - z;
        if (Math.abs(c * dx - s * dz) <= half && Math.abs(s * dx + c * dz) <= half) full[k * w + i] = 1;
      }
    }
  };
  let count = 0;
  /** `along`: angle of the row, measured like the yaw of a plant. `apart`: how much of its side must be free. */
  const plant = (x: number, z: number, along: number, size: number, apart = 0.8): boolean => {
    if (x < x0 || x > x1 || z < z0 || z > z1) return false;
    const spot = Math.floor((z - z0) / cell) * w + Math.floor((x - x0) / cell);
    if (full[spot]) return false;
    const half = (PATCH / 2) * size;
    // Corners may stand on the bund by a hand: the patch is square, the hills at its corners are not.
    const room = half * 0.82 + margin;
    if (rim[spot] < room - 0.29) return false;
    const c = Math.cos(along);
    const s = Math.sin(along);
    if (!free(x, z, c, s, half * apart)) return false;
    if (rim[spot] < room + 0.29) {
      const i = nearest[spot];
      if (Math.min(toEdge((i + n - 1) % n, x, z), toEdge(i, x, z), toEdge((i + 1) % n, x, z)) < room) return false;
    }
    mark(x, z, c, s, half);
    put({ x, y: high(x, z), z, yaw: eastward(along), size });
    count++;
    return true;
  };

  const along = field.rows;
  const line: Ground2[] = typeof along === 'number'
    ? [[(x0 + x1) / 2 - Math.cos(along) * 200, (z0 + z1) / 2 - Math.sin(along) * 200], [(x0 + x1) / 2 + Math.cos(along) * 200, (z0 + z1) / 2 + Math.sin(along) * 200]]
    : [...(along ?? longestEdge(outline))];
  const [fx, fz] = [line[0], line[1]];
  const [bx, bz] = [line[line.length - 1], line[line.length - 2]];
  // Beyond the ends of the line the rows go straight on.
  const stretch = (p: Ground2, q: Ground2): Ground2 => {
    const l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1;
    return [p[0] + ((p[0] - q[0]) / l) * 60, p[1] + ((p[1] - q[1]) / l) * 60];
  };
  const guide = [stretch(fx, fz), ...line, stretch(bx, bz)];
  const reach = Math.hypot(x1 - x0, z1 - z0);
  for (const side of [1, -1]) {
    let barren = 0;
    for (let row = 0; row * PATCH < reach && barren < 9; row++) {
      const off = side * (PATCH / 2 + 0.02 + row * PATCH);
      let planted = 0;
      let rest = PATCH * (((row * 7) % 10) / 10);
      for (let i = 0; i + 1 < guide.length; i++) {
        const [ax, az] = guide[i];
        const dx = guide[i + 1][0] - ax;
        const dz = guide[i + 1][1] - az;
        const l = Math.hypot(dx, dz);
        if (l < 1e-3) continue;
        const [ux, uz] = [dx / l, dz / l];
        // The normal turns smoothly from one piece to the next, otherwise rows would tear open at every corner of the line.
        const before = i ? unit2(guide[i][0] - guide[i - 1][0], guide[i][1] - guide[i - 1][1]) : [ux, uz];
        const after = i + 2 < guide.length ? unit2(guide[i + 2][0] - guide[i + 1][0], guide[i + 2][1] - guide[i + 1][1]) : [ux, uz];
        const [sx, sz] = unit2(before[0] + ux, before[1] + uz);
        const [ex, ez] = unit2(after[0] + ux, after[1] + uz);
        const [px, pz] = [ax - sz * off, az + sx * off];
        const [qx, qz] = [ax + dx - ez * off, az + dz + ex * off];
        const long = Math.hypot(qx - px, qz - pz);
        if ((qx - px) * ux + (qz - pz) * uz <= 0) continue;
        while (rest < long) {
          const t = rest / long;
          const x = px + (qx - px) * t;
          const z = pz + (qz - pz) * t;
          // Where one does not fit the next is tried a hand further on, so that no holes are left in a bend.
          if (plant(x, z, Math.atan2(-(qz - pz), qx - px), 1)) {
            planted++;
            rest += PATCH;
          } else rest += 0.2;
        }
        rest -= long;
      }
      barren = planted ? 0 : barren + 1;
    }
  }
  // What is left over: strips along the upper edge, wedges, tips. In standing rice nobody sees that two patches share some ground.
  const [ax, az] = guide[1];
  const lead = Math.atan2(-(guide[2][1] - az), guide[2][0] - ax);
  for (const [size, apart] of [[1, 0.7], [0.86, 0.3], [0.62, 0.3]] as const) {
    for (let z = z0 + 0.2; z < z1; z += 0.2) {
      crossings(outline, z, cuts);
      for (let c = 0; c + 1 < cuts.length; c += 2) {
        for (let x = cuts[c] + 0.3; x < cuts[c + 1] - 0.2; x += 0.2) {
          const at = Math.floor((z - z0) / cell) * w + Math.floor((x - x0) / cell);
          if (full[at]) continue;
          const i = nearest[at];
          const by = rim[at] < 1.5 ? outline[i] : null;
          const from = outline[(i + n - 1) % n];
          // Close to an edge they stand along it.
          plant(x, z, by ? Math.atan2(-(by[1] - from[1]), by[0] - from[0]) : lead, size, apart);
        }
      }
    }
  }
  return count;
}

/** Where a line of equal z crosses the outline, from west to east: in, out, in, out. */
function crossings(outline: readonly Ground2[], z: number, out: number[]): void {
  out.length = 0;
  for (let i = 0, k = outline.length - 1; i < outline.length; k = i++) {
    const [px, pz] = outline[i];
    const [qx, qz] = outline[k];
    if (pz > z !== qz > z) out.push(px + ((qx - px) * (z - pz)) / (qz - pz));
  }
  out.sort((a, b) => a - b);
}

const desk = (): { full: Uint8Array; rim: Float32Array; edge: Uint32Array } => ({ full: new Uint8Array(0), rim: new Float32Array(0), edge: new Uint32Array(0) });
let scratch = desk();

/** Gives the memory for working out fields back, once all are planted. */
export const clearDesk = (): void => void (scratch = desk());

const SPOTS: readonly Ground2[] = [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];

const unit2 = (x: number, z: number): [number, number] => {
  const l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
};
