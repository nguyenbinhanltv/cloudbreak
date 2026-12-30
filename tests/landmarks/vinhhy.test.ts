import { describe, expect, it } from 'vitest';
import { VinhHy } from '../../src/tracks/VinhHy';
import { landmarks } from '../../src/tracks/vinhhy/landmarks';
import { builtGround, LANE_END, LANES, PIER, QUAY, quayEdge, VILLAGE } from '../../src/tracks/vinhhy/layout';
import { poleGround } from '../../src/tracks/vinhhy/poles';
import { roadside } from '../../src/tracks/vinhhy/roadside';
import { sound } from '../../src/tracks/vinhhy/sound';
import { stopsClear } from '../../src/tracks/vinhhy/stops';
import { runStations } from '../../src/world/landmarks/verge';
import { RoadPath } from '../../src/world/RoadPath';

const path = new RoadPath(VinhHy);
const set = roadside(path);
const p = { x: 0, y: 0, z: 0 };

describe('the built things of Vĩnh Hy', () => {
  it('leave the view over the bay free on the left, from the last block to the head of the bay', () => {
    const bay = (s: number): boolean => s > 2920 && s < 3530;
    expect(set.signs.filter((q) => q.side === 'left' && bay(q.s))).toHaveLength(0);
    expect(set.curves.filter((c) => c.side === 'left' && (bay(c.from) || bay(c.to)))).toHaveLength(0);
    expect(set.flags.filter((f) => f.side === 'left' && (bay(f.from) || bay(f.to)))).toHaveLength(0);
    // Only beads on the rail, and none at all for the first seconds of the view.
    expect(set.posts.filter((q) => q.model !== 'reflector').flatMap(runStations).filter(bay)).toHaveLength(0);
    expect(set.posts.flatMap(runStations).filter((s) => s > 2932 && s < 3060)).toHaveLength(0);
  });

  it('make a village of about 150 houses that keeps off the road and its own lanes', () => {
    const { houses } = VILLAGE;
    expect(houses.length).toBeGreaterThan(140);
    expect(houses.length).toBeLessThan(175);
    for (const { s, d, model } of houses) {
      path.toWorld(s, d, p);
      expect(path.nearest(p.x, p.z, 200)!.dist, model).toBeGreaterThan(14);
      expect(d).toBeLessThan(LANE_END + 6);
    }
    const front = houses.filter((h) => h.row === 1 && h.model !== 'public').sort((a, b) => a.s - b.s);
    for (let i = 1; i < front.length; i++) expect(front[i].s - front[i - 1].s, `${front[i].s}`).toBeGreaterThan(4.3);
    for (const h of front) expect(LANES.every((l) => Math.abs(l - h.s) > 5), `${h.s}`).toBe(true);
    // No house twice in a row.
    for (let i = 1; i < front.length; i++) expect(front[i].model === front[i - 1].model).toBe(false);
  });

  it('end the quay before the pier reaches deep water, and join the two', () => {
    const near = path.nearest(PIER.from[0], PIER.from[1], 80)!;
    expect(near.s).toBeGreaterThan(QUAY.from);
    expect(near.s).toBeLessThan(QUAY.to);
    expect(-near.d).toBeLessThan(quayEdge(near.s));
    const far = path.nearest(PIER.to[0], PIER.to[1], 160)!;
    expect(-far.d).toBeGreaterThan(80);
  });

  it('keep the plants off houses, lanes, poles and the shrine', () => {
    const { keepClear = [] } = landmarks;
    expect(keepClear).toHaveLength(builtGround().length + poleGround().length + stopsClear.length);
    expect(keepClear.length).toBeGreaterThan(VILLAGE.houses.length);
    for (const c of poleGround()) if (c.shape === 'disc') expect(path.nearest(c.x, c.z, 400)?.dist ?? 400).toBeGreaterThan(9.5);
  });

  it('give every sounding zone a name the track knows', () => {
    for (const id of Object.keys(sound.zones ?? {})) expect(VinhHy.zones.some((z) => z.id === id), id).toBe(true);
    expect(sound.zones?.['hem-da'].sea).toBe(0);
  });
});
