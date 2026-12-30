import { describe, expect, it } from 'vitest';
import { Drums } from '../../src/audio/Drums';

/** The times of all strokes while the avalanche is `near`, with a picture every `frame` seconds. */
function strokes(near: (t: number) => number | null, seconds: number, frame = 1 / 60, drums = new Drums()) {
  const out: { at: number; sound: string; level: number }[] = [];
  for (let i = 0; i * frame < seconds; i++) for (const s of drums.due(i * frame, near(i * frame))) out.push({ at: i * frame + s.in, sound: s.sound, level: s.level });
  return out;
}
const loud = (list: ReturnType<typeof strokes>): number[] => list.filter((s) => s.level === 0).map((s) => s.at);

describe('the drum behind the avalanche', () => {
  it('beats faster and denser the closer it comes, and never two strokes at once', () => {
    const [far, middle, close] = [0, 0.5, 1].map((near) => strokes(() => near, 10));
    expect(middle.length).toBeGreaterThan(far.length * 1.5);
    expect(close.length).toBeGreaterThan(middle.length * 1.3);
    expect(far.some((s) => s.sound === 'drumRim')).toBe(false);
    for (const list of [far, middle, close]) for (let i = 1; i < list.length; i++) expect(list[i].at - list[i - 1].at).toBeGreaterThan(0.12);
  });

  it('keeps the same time with a slow picture as with a fast one', () => {
    const [fast, slow] = [1 / 120, 1 / 12].map((frame) => loud(strokes(() => 0.4, 8, frame)));
    expect(slow.length).toBeGreaterThan(8);
    slow.forEach((at, i) => expect(at).toBeCloseTo(fast[i], 6));
  });

  it('is silent while nothing comes, begins with a loud stroke, and does not catch up after a break', () => {
    const drums = new Drums();
    expect(drums.due(0, null)).toEqual([]);
    expect(drums.due(3, 0.2)[0]).toMatchObject({ in: 0, sound: 'drum', level: 0 });
    // The game stood still for a minute.
    expect(drums.due(63, 0.2).length).toBeLessThan(3);
    expect(drums.due(63.2, null)).toEqual([]);
    expect(drums.due(64, 0.9)[0]).toMatchObject({ in: 0, level: 0 });
  });
});
