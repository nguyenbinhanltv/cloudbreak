import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Digits } from '../../src/ui/digits';
import { reveal, shift, StyleSlot, turn } from '../../src/ui/steps';

describe('steps', () => {
  it('covers the whole way and clamps the rest', () => {
    expect(shift(0)).toBe('translateX(0.000%)');
    expect(shift(0.5)).toBe('translateX(50.000%)');
    expect(shift(7)).toBe('translateX(100.000%)');
    expect(reveal(0)).toBe('translateX(-100.000%)');
    expect(reveal(1)).toBe('translateX(0.000%)');
    expect(reveal(-2)).toBe('translateX(-100.000%)');
    expect(turn(45)).toBe('rotate(-45deg)');
    expect(turn(400)).toBe('rotate(-90deg)');
  });

  it('treats a missing number as the start', () => {
    expect(shift(Number.NaN)).toBe('translateX(0.000%)');
    expect(turn(Number.NaN)).toBe(turn(0));
  });
});

describe('StyleSlot', () => {
  it('writes only when something changed', () => {
    const write = vi.fn();
    const slot = new StyleSlot({ set transform(value: string) { write(value); } } as CSSStyleDeclaration);
    slot.transform('a');
    slot.transform('a');
    slot.transform('b');
    expect(write.mock.calls).toEqual([['a'], ['b']]);
  });
});

describe('Digits', () => {
  /** Just enough of a document to hold text and count the writes. */
  class Fake {
    className = '';
    writes = 0;
    readonly children: Fake[] = [];
    constructor(private text = '') {}
    set data(value: string) {
      this.text = value;
      this.writes++;
    }
    appendChild(child: Fake): void {
      this.children.push(child);
    }
    get all(): string {
      return this.text + this.children.map((c) => c.all).join('');
    }
    get total(): number {
      return this.writes + this.children.reduce((n, c) => n + c.total, 0);
    }
  }
  beforeAll(() => void vi.stubGlobal('document', { createTextNode: (t: string) => new Fake(t), createElement: () => new Fake() }));
  afterAll(() => void vi.unstubAllGlobals());
  const inside = (d: Digits): Fake => d.el as unknown as Fake;

  it('keeps leading digits blank', () => {
    const speed = new Digits('000');
    for (const [value, text] of [[0, '0'], [87, '87'], [214, '214'], [9, '9'], [100, '100']] as const) {
      speed.set(value);
      expect(inside(speed).all).toBe(text);
    }
  });

  it('reads as a clock', () => {
    const clock = new Digits('00:00.00', 5);
    for (const [value, text] of [[0, '0:00.00'], [1_2333, '1:23.33']] as const) {
      clock.set(value);
      expect(inside(clock).all).toBe(text);
    }
  });

  it('puts a mark between thousands only when there are some, in the way of the language', () => {
    const score = new Digits('00,000');
    for (const [value, text] of [[0, '0'], [940, '940'], [1862, '1,862'], [12_050, '12,050'], [7, '7']] as const) {
      score.set(value);
      expect(inside(score).all).toBe(text);
    }
    score.setSign('.');
    expect(inside(score).all).toBe('7');
    score.set(1862);
    expect(inside(score).all).toBe('1.862');
    score.setSign(',');
    expect(inside(score).all).toBe('1,862');
  });

  it('touches only the digits that differ', () => {
    const speed = new Digits('000');
    speed.set(214);
    const before = inside(speed).total;
    speed.set(215);
    speed.set(215);
    expect(inside(speed).total - before).toBe(1);
  });
});
