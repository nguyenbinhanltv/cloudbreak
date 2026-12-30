import { describe, expect, it } from 'vitest';
import { landmarks } from '../../src/tracks/mapileng/landmarks';
import { ALTAR, beside, facing, FIELD_EDGES, LANES, LAY_BY, MEMORIAL, PLOTS, POLES, STONE_FIELDS, STONE_VILLAGE } from '../../src/tracks/mapileng/layout';
import { roadside } from '../../src/tracks/mapileng/roadside';
import { sound } from '../../src/tracks/mapileng/sound';
import { MaPiLeng } from '../../src/tracks/MaPiLeng';
import { RoadPath } from '../../src/world/RoadPath';

const path = new RoadPath(MaPiLeng);

describe('what people built at Mã Pì Lèng', () => {
  it('lays both villages along the road as it is', () => {
    for (const street of [STONE_VILLAGE, STONE_FIELDS]) {
      const [from, to] = street === STONE_VILLAGE ? [-140, 230] : [3066, 3530];
      for (let s = from; s <= to; s += 10) {
        const p = { x: 0, y: 0, z: 0 };
        path.toWorld(s, 0, p);
        const [x, z] = beside(street, s, 0);
        expect(Math.hypot(x - p.x, z - p.z), `s ${s}`).toBeLessThan(0.6);
      }
    }
  });

  it('puts what the document gives in world coordinates where it says', () => {
    const memorial = path.nearest(1176, -10, 60)!;
    expect(memorial.s).toBeCloseTo(MEMORIAL.s, -0.5);
    expect(path.nearest(ALTAR[0], ALTAR[1], 60)!.d).toBeGreaterThan(12);
    expect(path.nearest(LAY_BY.x, LAY_BY.z, 60)!.d).toBeLessThan(-14);
  });

  it('has houses that look to the road and yards that do not touch each other or the road', () => {
    for (const p of PLOTS) {
      const [x, z] = beside(p.street, p.s, p.d);
      const turn = facing(p);
      const ahead = path.nearest(x + Math.sin(turn) * 8, z + Math.cos(turn) * 8, 120)!;
      expect(Math.abs(ahead.d), `${p.s}`).toBeLessThan(Math.abs(p.d) - 7);
      expect(Math.abs(p.askew)).toBeLessThan(0.27);
      expect(Math.abs(p.d) - p.half[1]).toBeGreaterThan(12);
    }
    for (const a of PLOTS) for (const b of PLOTS) {
      if (a === b || a.street !== b.street) continue;
      const apart = Math.max(Math.abs(a.s - b.s) - a.half[0] - b.half[0], Math.abs(a.d - b.d) - a.half[1] - b.half[1]);
      expect(apart, `${a.s} and ${b.s}`).toBeGreaterThan(2);
    }
  });

  it('keeps poles and lanes out of the yards', () => {
    const inside = (x: number, z: number, room: number): boolean => PLOTS.some((p) => {
      const [cx, cz] = beside(p.street, p.s, p.d);
      const { fx, fz } = p.street;
      return Math.abs((x - cx) * fx + (z - cz) * fz) < p.half[0] + room && Math.abs(-(x - cx) * fz + (z - cz) * fx) < p.half[1] + room;
    });
    for (const [x, z] of POLES.flat()) expect(inside(x, z, 0.6), `pole ${x.toFixed(0)}, ${z.toFixed(0)}`).toBe(false);
    for (const { street, points } of LANES) for (let i = 1; i < points.length; i++) for (let t = 0; t <= 1; t += 0.1) {
      const [s, d] = [0, 1].map((k) => points[i - 1][k] + (points[i][k] - points[i - 1][k]) * t);
      expect(inside(...beside(street, s, d), 0.3), `lane at ${s.toFixed(0)}, ${d.toFixed(0)}`).toBe(false);
    }
    expect(FIELD_EDGES).toHaveLength(3);
  });

  it('leaves the window of the reveal empty and the middle of the road without wires', () => {
    const { signs, curves, flags, mirrors, lines, stones, things } = roadside;
    for (const c of [...curves, ...flags]) expect(c.side === 'left' && c.to > 1346 && c.from < 1650).toBe(false);
    for (const m of mirrors) expect(m.s > 1346 && m.s < 1650).toBe(false);
    for (const it of signs) expect(it.side ?? 'right').toBe('right');
    expect(stones.filter((it) => it.s > 1346 && it.s < 1660 && !('km' in it))).toHaveLength(0);
    expect(lines).toHaveLength(0);
    expect(things).toHaveLength(0);
    for (const [x, z] of POLES.flat()) {
      const n = path.nearest(x, z, 80);
      if (n) expect(n.s > 700 && n.s < 3060, `pole at ${n.s.toFixed(0)}`).toBe(false);
    }
  });

  it('gives every sounding zone a name the track knows, and the plants what they have to leave free', () => {
    for (const id of Object.keys(sound.zones ?? {})) expect(MaPiLeng.zones.some((z) => z.id === id), id).toBe(true);
    expect((landmarks.keepClear ?? []).length).toBeGreaterThan(60);
  });
});
