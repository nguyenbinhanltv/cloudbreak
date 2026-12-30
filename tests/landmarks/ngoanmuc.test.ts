import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NgoanMuc } from '../../src/tracks/NgoanMuc';
import { landmarks } from '../../src/tracks/ngoanmuc/landmarks';
import { HOMES, STALLS } from '../../src/tracks/ngoanmuc/layout';
import { ALONG, APART, AT, KNEES, MEETINGS, onLine, pipeY, plan, RADIUS, STAND, TRESTLES, UNDER_ROAD } from '../../src/tracks/ngoanmuc/pipes';
import { roadside } from '../../src/tracks/ngoanmuc/roadside';
import { sound } from '../../src/tracks/ngoanmuc/sound';
import { signOf, edgeAt } from '../../src/world/landmarks/verge';
import { RoadPath } from '../../src/world/RoadPath';

const path = new RoadPath(NgoanMuc);
const at = (s: number, d: number): { x: number; y: number; z: number } => {
  const p = { x: 0, y: 0, z: 0 };
  path.toWorld(s, d, p);
  return p;
};

describe('the two pipes', () => {
  const land = readFileSync('blender/environments/terrain/places/ngoanmuc.py', 'utf8');

  it('run on the line for which the land was baked', () => {
    const pairs = (name: string): number[][] => {
      const from = land.indexOf(`\nPIPE = [`);
      const text = land.slice(from, land.indexOf(']', from));
      return name === 'PIPE' ? [...text.matchAll(/\((-?[\d.]+), (-?[\d.]+)\)/g)].map((m) => [Number(m[1]), Number(m[2])]) : [];
    };
    expect(pairs('PIPE')).toEqual(KNEES.map((k) => [k.u, k.y]));
    expect(land).toContain(`PIPE_AT, PIPE_DIR = np.array([${AT[0]}, ${AT[1]}]), np.array([${ALONG[0]}, ${ALONG[1]}])`);
    expect(Number(/STAND = ([\d.]+)/.exec(land)?.[1])).toBe(STAND);
  });

  it('meet the road six times, below its bridges or high enough above it', () => {
    expect(MEETINGS).toHaveLength(6);
    for (const { s, over, board } of MEETINGS) {
      const p = at(s, 0);
      const { u, v } = onLine(p.x, p.z);
      expect(Math.abs(v), `s ${s}`).toBeLessThan(6);
      // The board tells the height above the sea: 200 m more than the road of the game.
      expect(Math.abs(board - 200 - p.y), `board ${board}`).toBeLessThan(1.5);
      for (const side of ['left', 'right'] as const) {
        for (const pipe of [-APART, APART]) {
          // Where the pipe passes the edge of the road.
          let best = { gap: Infinity, u: 0 };
          for (let k = -20; k <= 20; k += 0.25) {
            const [x, z] = plan(u + k, pipe);
            const q = path.nearest(x, z, 40);
            const gap = q ? Math.abs(q.d - signOf(side) * edgeAt(path, q.s, side)) : Infinity;
            if (gap < best.gap) best = { gap, u: u + k };
          }
          const [x, z] = plan(best.u, pipe);
          const q = path.nearest(x, z, 40)!;
          const road = at(q.s, q.d).y;
          if (over) expect(pipeY(best.u) - RADIUS - road, `s ${s} ${side}`).toBeGreaterThan(5);
          else {
            expect(road - 0.9 - (pipeY(best.u) + RADIUS), `s ${s} ${side}`).toBeGreaterThan(0);
            // Ring supports, wider than the pipe, stand outside the slab.
            expect(UNDER_ROAD.some(([from, to]) => best.u > from + 1 && best.u < to - 1), `u ${best.u}`).toBe(true);
          }
        }
      }
    }
  });

  it('stand on trestles outside the parapets', () => {
    for (const u of TRESTLES) {
      for (const v of [-3.6, 3.6]) {
        const [x, z] = plan(u, v);
        const q = path.nearest(x, z, 40);
        if (q) expect(Math.abs(q.d) - edgeAt(path, q.s, q.d < 0 ? 'left' : 'right'), `trestle ${u}`).toBeGreaterThan(0.8);
      }
    }
  });
});

describe('the roadside of Ngoạn Mục', () => {
  it('leaves the two great views empty', () => {
    const free = (s: number): boolean => (s < 1048 || s > 1420) && (s < 1508 || s > 1560);
    for (const it of [...roadside.signs, ...roadside.mirrors, ...roadside.stones, ...roadside.things]) expect(free(it.s), `${it.s}`).toBe(true);
    for (const run of [...roadside.curves, ...roadside.flags, ...roadside.posts]) expect(free(run.from) && free(run.to), `${run.from}`).toBe(true);
  });

  it('puts stalls and houses behind the fence and leaves room between them', () => {
    for (const { s, d } of [...STALLS, ...HOMES]) expect(d - edgeAt(path, s, 'right')).toBeGreaterThan(5);
    const spots = HOMES.map(({ s, d }) => at(s, d + 5));
    spots.forEach((a, i) => spots.slice(i + 1).forEach((b, k) => expect(Math.hypot(a.x - b.x, a.z - b.z), `houses ${i} and ${i + k + 1}`).toBeGreaterThan(8)));
  });

  it('keeps the plants off the pipes, the halls and the piers', () => {
    const clear = landmarks.keepClear ?? [];
    expect(clear.filter((k) => k.shape === 'path').length).toBeGreaterThanOrEqual(5);
    expect(clear.filter((k) => k.shape === 'disc').length).toBeGreaterThanOrEqual(6);
    expect(clear.filter((k) => k.shape === 'box').length).toBe(4);
  });

  it('gives every sounding zone a name the track knows', () => {
    for (const id of Object.keys(sound.zones ?? {})) expect(NgoanMuc.zones.some((z) => z.id === id), id).toBe(true);
  });
});
