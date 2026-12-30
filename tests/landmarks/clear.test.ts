import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { TRACKS } from '../../src/config/GameConfig';
import { HaiVan } from '../../src/tracks/HaiVan';
import { landmarks } from '../../src/tracks/haivan/landmarks';
import { keepClear } from '../../src/world/landmarks/clear';
import { layOutRoadside } from '../../src/world/landmarks/layout';
import { RoadPath } from '../../src/world/RoadPath';

const hash = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

describe('ground the plants leave free', () => {
  it.each(TRACKS.map((t) => [t.id, t] as const))('covers every sign, board and pole of %s', (_, def) => {
    const path = new RoadPath(def);
    const set = layOutRoadside(path);
    const clear = keepClear({ models: [], roadside: set }, path);
    const signs = clear.filter((c) => c.shape === 'sign');
    const discs = clear.filter((c) => c.shape === 'disc');
    expect(signs.length).toBe(set.signs.length + set.curves.length + set.mirrors.length + 3 * set.ramps.length);
    expect(discs.length).toBe(set.lines.flat().length);
    for (const c of clear) for (const v of Object.values(c)) if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
  });

  it('takes a set, a function or nothing', () => {
    const path = new RoadPath(HaiVan);
    const set = layOutRoadside(path);
    expect(keepClear({ models: [], roadside: () => set }, path)).toEqual(keepClear({ models: [], roadside: set }, path));
    expect(keepClear({ models: [] }, path)).toEqual([]);
    expect(keepClear({ models: [], keepClear: [{ shape: 'disc', x: 1, z: 2, radius: 3 }] }, path)).toHaveLength(1);
  });
});

// The finished track. A new hash means that something of it moved: only change it on purpose.
it('the furniture of Hải Vân is what it was', () => {
  const path = new RoadPath(HaiVan);
  expect(hash(landmarks.roadside)).toBe('db8d9c4e62b6312f');
  expect(hash(keepClear(landmarks, path))).toBe('c4c027159f6b18f3');
});
