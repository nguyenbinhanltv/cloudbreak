import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_LANGUAGE, setLanguage } from '../../src/i18n';
import { clockValue, formatDecimal, formatDelta, formatDistance, formatInt, formatTime, titleCase } from '../../src/ui/format';

describe('formatTime', () => {
  it('writes lap times the racing way', () => {
    expect(formatTime(78.902)).toBe('1:18.902');
    expect(formatTime(5.04)).toBe('0:05.040');
    expect(formatTime(61.239, 2)).toBe('1:01.24');
    expect(formatTime(98, 0)).toBe('1:38');
    expect(formatTime(725.5)).toBe('12:05.500');
  });

  it('rounds before it splits, so there is never a second 60', () => {
    expect(formatTime(59.9996)).toBe('1:00.000');
    expect(formatTime(119.996, 2)).toBe('2:00.00');
  });

  it('shows dashes when there is no time', () => {
    expect(formatTime(null)).toBe('-:--.---');
    expect(formatTime(undefined, 2)).toBe('-:--.--');
    expect(formatTime(Number.NaN)).toBe('-:--.---');
    expect(formatTime(Infinity)).toBe('-:--.---');
  });

  it('never goes below zero', () => expect(formatTime(-3)).toBe('0:00.000'));
});

describe('formatDelta', () => {
  it('always carries a sign, with a real minus', () => {
    expect(formatDelta(-0.384)).toBe('\u22120.38');
    expect(formatDelta(1.2, 3)).toBe('+1.200');
  });

  it('does not call a rounded zero faster or slower', () => {
    expect(formatDelta(-0.001)).toBe('\u00b10.00');
    expect(formatDelta(0)).toBe('\u00b10.00');
  });
});

describe('numbers in both languages', () => {
  afterEach(() => void setLanguage(DEFAULT_LANGUAGE));

  it('groups thousands', () => {
    expect(formatInt(12480.4)).toBe('12,480');
    setLanguage('vi');
    expect(formatInt(12480.4)).toBe('12.480');
    expect(formatInt(1_234_567)).toBe('1.234.567');
    expect(formatInt(999)).toBe('999');
    expect(formatInt(-1500)).toBe('\u22121.500');
    expect(formatInt(-0.2)).toBe('0');
  });

  it('writes decimals', () => {
    expect(formatDecimal(1.84)).toBe('1.8');
    setLanguage('vi');
    expect(formatDecimal(1.84)).toBe('1,8');
    expect(formatDecimal(-15.1014, 3)).toBe('\u221215,101');
  });

  it('changes from metres to kilometres', () => {
    expect(formatDistance(840)).toBe('840 m');
    expect(formatDistance(3600)).toBe('3.6 km');
    setLanguage('vi');
    expect(formatDistance(3600)).toBe('3,6 km');
  });

  it('keeps lap times the same everywhere', () => {
    setLanguage('vi');
    expect(formatTime(78.902)).toBe('1:18.902');
  });
});

describe('clockValue', () => {
  it('packs minutes, seconds and hundredths, cut and not rounded', () => {
    expect(clockValue(0)).toBe(0);
    expect(clockValue(47.619)).toBe(4761);
    expect(clockValue(60)).toBe(1_0000);
    expect(clockValue(83.337)).toBe(1_2333);
  });

  it('survives binary fractions such as 0.29 * 100', () => {
    const wrong = Array.from({ length: 6000 }, (_, i) => i).filter((i) => clockValue(i / 100) !== i);
    expect(wrong).toEqual([]);
  });

  it('stays inside its digits', () => {
    expect(clockValue(-1)).toBe(0);
    expect(clockValue(7200)).toBe(99_0000);
  });
});

describe('titleCase', () => {
  it('lowers capitals with Vietnamese marks', () => {
    expect(titleCase('HẢI VÂN')).toBe('Hải Vân');
    expect(titleCase('MÃ PÌ LÈNG')).toBe('Mã Pì Lèng');
    expect(titleCase('Ô QUY HỒ')).toBe('Ô Quy Hồ');
    expect(titleCase('ĐƯỜNG TRƯỜNG')).toBe('Đường Trường');
  });

  it('leaves abbreviations and mixed case alone', () => {
    expect(titleCase('SAO LA GT')).toBe('Sao La GT');
    expect(titleCase('Vĩnh Hy')).toBe('Vĩnh Hy');
    expect(titleCase('')).toBe('');
  });
});
