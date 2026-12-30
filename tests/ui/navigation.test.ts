import { describe, expect, it } from 'vitest';
import { pickNext, type Box } from '../../src/ui/nav';

const box = (left: number, top: number, width: number, height: number): Box => ({ left, right: left + width, top, bottom: top + height });

describe('pickNext', () => {
  it('walks down a list of rows with different widths', () => {
    const rows = [box(60, 0, 320, 70), box(60, 80, 120, 50), box(60, 140, 200, 50)];
    expect(pickNext(rows[0], rows, 'down')).toBe(1);
    expect(pickNext(rows[1], rows, 'down')).toBe(2);
    expect(pickNext(rows[2], rows, 'up')).toBe(1);
    expect(pickNext(rows[2], rows, 'down')).toBe(-1);
  });

  it('prefers the row below over a closer thing beside it', () => {
    const from = box(300, 100, 100, 40);
    const below = box(300, 200, 100, 40);
    const beside = box(520, 150, 100, 40);
    expect(pickNext(from, [beside, below], 'down')).toBe(1);
  });

  it('moves sideways between a list and its detail', () => {
    const line = box(60, 300, 580, 60);
    const action = box(780, 860, 220, 70);
    expect(pickNext(line, [action], 'right')).toBe(0);
    expect(pickNext(action, [line], 'left')).toBe(0);
    expect(pickNext(line, [action], 'left')).toBe(-1);
  });

  it('accepts neighbours that overlap a little', () => {
    const a = box(0, 0, 100, 44);
    const b = box(0, 40, 100, 44);
    expect(pickNext(a, [b], 'down')).toBe(0);
    expect(pickNext(b, [a], 'up')).toBe(0);
  });

  it('never picks something whose centre is not ahead', () => {
    const from = box(0, 0, 100, 100);
    expect(pickNext(from, [box(200, 0, 50, 100)], 'down')).toBe(-1);
    expect(pickNext(from, [], 'down')).toBe(-1);
  });
});
