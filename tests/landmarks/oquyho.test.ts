import { describe, expect, it } from 'vitest';
import { OQuyHo } from '../../src/tracks/OQuyHo';
import { landmarks } from '../../src/tracks/oquyho/landmarks';
import { FOG, roadside, wallMarks } from '../../src/tracks/oquyho/roadside';
import { sound } from '../../src/tracks/oquyho/sound';
import { runStations } from '../../src/world/landmarks/verge';
import { RoadPath } from '../../src/world/RoadPath';

const path = new RoadPath(OQuyHo);
const set = roadside(path);

describe('the roadside of Ô Quy Hồ', () => {
  it('leaves no gap in the reflectors of the fog forest, on either side', () => {
    for (const side of ['left', 'right'] as const) {
      const verge = set.posts.filter((p) => p.side === side && p.model === 'fog_post').flatMap(runStations).filter((s) => s <= FOG.to);
      const posts = [...verge, ...wallMarks(path).filter((m) => m.side === side).map((m) => m.s)].sort((a, b) => a - b);
      expect(posts[0]).toBeLessThan(-120);
      expect(posts[posts.length - 1]).toBeGreaterThan(FOG.to - 21);
      for (let i = 1; i < posts.length; i++) expect(posts[i] - posts[i - 1], `${side} ${posts[i]}`).toBeLessThanOrEqual(20);
    }
    expect(wallMarks(path).filter((m) => !m.post).length).toBeGreaterThan(60);
  });

  it('keeps everything tall off the view to the right between the notch and the hairpin', () => {
    const free = (s: number): boolean => s < 1480 || s > 2220;
    expect(set.lines.flat().every((p) => p.s <= 560)).toBe(true);
    expect(set.signs.every((sign) => free(sign.s))).toBe(true);
    expect(set.flags.every((f) => free(f.from) && free(f.to))).toBe(true);
    expect(set.curves.filter((c) => c.side === 'right').every((c) => free(c.from) && free(c.to))).toBe(true);
    // At the view itself nothing but the road, its blocks and the stele.
    expect([...set.signs, ...set.things, ...set.stones].filter((it) => it.s > 1545 && it.s < 1620 && 'sign' in it)).toHaveLength(0);
  });

  it('keeps the plants away from what people built', () => {
    const boxes = (landmarks.keepClear ?? []).filter((k) => k.shape === 'box');
    for (const [x, z] of [[42, 60], [487, 49], [483, 80], [511, 89], [510, 120], [535, 130]]) expect(boxes.some((b) => b.x === x && b.z === z), `${x}, ${z}`).toBe(true);
  });

  it('gives every sounding zone a name the track knows', () => {
    for (const id of Object.keys(sound.zones ?? {})) expect(OQuyHo.zones.some((z) => z.id === id), id).toBe(true);
  });
});
