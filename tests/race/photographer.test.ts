import { describe, expect, it } from 'vitest';
import { TRACKS } from '../../src/config/GameConfig';
import { en } from '../../src/i18n/en';
import { vi } from '../../src/i18n/vi';
import { Photographer } from '../../src/racing/Photographer';
import { AVALANCHE, layOut, SAOLA, type Pile, type SnowHunt } from '../../src/racing/SnowHunt';
import { RoadPath } from '../../src/world/RoadPath';

const path = new RoadPath(TRACKS.find((t) => t.id === 'oquyho')!);

/** As much of a run as the photographer looks at. */
function run(piles: Pile[] = []) {
  const state = { snapshot: { gap: null as number | null }, saola: 'waits', piles, dragon: { gate: null as number | null } };
  return { state, photographer: new Photographer(state as unknown as SnowHunt, path) };
}
const picture = (): HTMLCanvasElement => ({}) as HTMLCanvasElement;

describe('the photographer', () => {
  it('takes the avalanche when it is near, and again only when it comes nearer', () => {
    const { state, photographer } = run();
    const at = (gap: number | null): string | null => ((state.snapshot.gap = gap), photographer.due(0.016, 3000));
    expect([null, 80, 41, 39, 38, 45, 39, 23, 30, 23, 14, 14, 3, 0].map(at)).toEqual([null, null, null, 'avalanche', null, null, null, 'avalanche', null, null, 'avalanche', null, null, null]);
  });

  it('takes one picture where it comes close at once', () => {
    const { state, photographer } = run();
    state.snapshot.gap = 10;
    expect([1, 2, 3, 4].map(() => photographer.due(0.016, 3000))).toEqual(['avalanche', null, null, null]);
  });

  it('takes the first treasure, with the lid in the air', () => {
    const { photographer } = run();
    const pile = (kind: string): void => photographer.onEvent('snow:pile', { kind, points: 1 } as never);
    pile('gift');
    expect(photographer.due(1, 500)).toBeNull();
    pile('gold');
    expect(photographer.due(0.05, 500)).toBeNull();
    expect(photographer.due(0.08, 503)).toBe('treasure');
    pile('gold');
    expect(photographer.due(1, 900)).toBeNull();
  });

  it('takes the dragon once, when its head is over the road and the car not yet below it', () => {
    const { state, photographer } = run();
    const at = (gate: number | null): string | null => ((state.dragon.gate = gate), photographer.due(0.016, 1800));
    expect([null, -0.5, 0, 0.2, 0.4, 0.5, 0.9, null].map(at)).toEqual([null, null, null, null, 'dragon', null, null, null]);
  });

  it('takes the saola from beside it, and only when it was met', () => {
    const { state, photographer } = run();
    expect(photographer.due(0.016, SAOLA.meets)).toBeNull();
    state.saola = 'met';
    expect(photographer.due(0.016, SAOLA.meets - 60)).toBeNull();
    expect(photographer.due(0.016, SAOLA.meets - 10)).toBe('saola');
    expect(photographer.due(0.016, SAOLA.meets - 9)).toBeNull();
  });

  it('stands on the road, or higher than what lies beside it, and in no heap', () => {
    let high = 0;
    let views = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const { piles } = layOut(path, seed);
      const { photographer } = run(piles);
      for (let s = AVALANCHE.wakes; s < AVALANCHE.ends; s += 6)
        for (const d of [-3.5, -1.5, 0, 1.5, 3.5]) {
          const { at: [side, up, ahead], look } = photographer.view('avalanche', s, d);
          views++;
          expect(look[2]).toBeLessThan(ahead);
          if (up > 3) { high++; continue; }
          const x = d + side;
          expect(x).toBeLessThan(path.lookup(path.halfRight, s + ahead));
          expect(x).toBeGreaterThan(-path.lookup(path.halfLeft, s + ahead));
          for (const p of piles) if (p.burst < 0) expect(Math.hypot(p.s - s - ahead, p.d - x)).toBeGreaterThan(2.3);
        }
    }
    expect(high / views).toBeLessThan(0.1);
  });

  it('keeps the rarest moment, and says only what is true at the end', () => {
    const { photographer } = run();
    expect(photographer.best({ saola: false, avalanche: 'buried', gate: false })).toBeNull();
    photographer.keep('avalanche', picture());
    expect(photographer.best({ saola: false, avalanche: 'buried', gate: false })?.moment).toBe('buried');
    photographer.keep('treasure', picture());
    expect(photographer.best({ saola: false, avalanche: 'buried', gate: false })?.moment).toBe('treasure');
    expect(photographer.best({ saola: false, avalanche: 'escaped', gate: false })?.moment).toBe('escaped');
    photographer.keep('dragon', picture());
    expect(photographer.best({ saola: false, avalanche: 'escaped', gate: false })?.moment).toBe('escaped');
    expect(photographer.best({ saola: false, avalanche: 'escaped', gate: true })?.moment).toBe('dragon');
    photographer.keep('saola', picture());
    expect(photographer.best({ saola: true, avalanche: 'escaped', gate: false })?.moment).toBe('saola');
    expect(photographer.best({ saola: false, avalanche: 'escaped', gate: false })?.moment).toBe('escaped');
  });

  it('has words for every moment in both languages', () => {
    for (const { snow } of [en, vi]) {
      const { moments } = snow.card;
      expect(Object.keys(moments).sort()).toEqual(['buried', 'dragon', 'escaped', 'saola', 'treasure']);
      for (const words of Object.values(moments)) for (const metres of [null, '7']) expect(words(metres)).not.toMatch(/null|undefined/);
      expect(moments.escaped('7')).toContain('7 m');
    }
  });
});
