import { describe, expect, it } from 'vitest';
import { dayAfter, timeTo } from '../../src/ui/today';

describe('the time to the next snow', () => {
  const at = (time: string): string | null => timeTo('2027-01-01', Date.parse(time));

  it('is told in hours, and in minutes when it is near', () => {
    expect(at('2026-12-31T00:00:00Z')).toBe('24 hours');
    expect(at('2026-12-31T02:40:00Z')).toBe('21 hours');
    expect(at('2026-12-31T22:29:00Z')).toBe('2 hours');
    expect(at('2026-12-31T22:31:00Z')).toBe('89 minutes');
    expect(at('2026-12-31T23:59:01Z')).toBe('1 minute');
  });

  it('is over once that snow lies there, wherever the player is', () => {
    expect(at('2027-01-01T00:00:00Z')).toBeNull();
    // Seven in the morning in Vietnam: the clock on the wall has long been on the first of January.
    expect(at('2027-01-01T06:59:00+07:00')).toBe('1 minute');
    expect(at('2027-01-01T07:00:00+07:00')).toBeNull();
  });

  it('counts days over the end of a month and a year', () => {
    expect([dayAfter('2026-12-31'), dayAfter('2027-02-28'), dayAfter('2028-02-28')]).toEqual(['2027-01-01', '2027-03-01', '2028-02-29']);
  });
});
