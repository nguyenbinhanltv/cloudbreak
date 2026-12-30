import { describe, expect, it } from 'vitest';
import { KhauPha } from '../../src/tracks/KhauPha';
import { landmarks } from '../../src/tracks/khaupha/landmarks';
import { roadside } from '../../src/tracks/khaupha/roadside';
import { sound } from '../../src/tracks/khaupha/sound';
import { SUN_GAPS, VAULT } from '../../src/tracks/khaupha/vault';
import { HOUSES } from '../../src/tracks/khaupha/villages';

describe('the roadside of Khau Phạ', () => {
  it('leaves the bowl empty: nothing taller than the parapet stands on its side', () => {
    const inBowl = (it: { side?: string; s: number }): boolean => it.side !== 'left' && it.s > 1375 && it.s < 1890;
    expect([...roadside.signs, ...roadside.things].filter(inBowl)).toEqual([]);
    for (const c of roadside.curves) expect(c.side === 'right' && c.to > 1375 && c.from < 1890).toBe(false);
    for (const f of [...roadside.flags, ...roadside.bunting]) expect(f.to < 1375 || f.from > 1890).toBe(true);
  });

  it('keeps plants out of every house', () => {
    const boxes = (landmarks.keepClear ?? []).filter((k) => k.shape === 'box');
    for (const [, x, z] of HOUSES) expect(boxes.some((b) => b.x === x && b.z === z), `${x}, ${z}`).toBe(true);
    expect(HOUSES).toHaveLength(13 + 6 + 17 + 7 + 8);
  });

  it('lets the sun into the bamboo from its own side, inside the vault', () => {
    for (const g of SUN_GAPS) {
      expect(g.side).toBe('left');
      expect(g.from > VAULT.from && g.to < VAULT.to && g.to - g.from >= 8).toBe(true);
    }
  });

  it('gives every sounding zone a name the track knows', () => {
    for (const id of Object.keys(sound.zones ?? {})) expect(KhauPha.zones.some((z) => z.id === id), id).toBe(true);
  });
});
