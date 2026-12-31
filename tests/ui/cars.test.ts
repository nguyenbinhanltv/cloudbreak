import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Color } from 'three';
import { PAINTS, VEHICLES } from '../../src/config/VehicleConfig';
import { DEFAULT_SELECTION, SaveData } from '../../src/core/SaveData';
import type { VehicleCard } from '../../src/core/types';
import { language, setLanguage, type Language } from '../../src/i18n';
import { chooseCar, compare, STATS } from '../../src/ui/cars';
import { paintOpen, SAOLA_PAGE } from '../../src/racing/finds';
import { mixPaint } from '../../src/vehicle/materials/paint';

const car = (id: string): VehicleCard => VEHICLES.find((v) => v.id === id)!;
const SPEED = 0, SPRINT = 1;
let before: Language;
beforeAll(() => {
  before = language;
  setLanguage('en');
});
afterAll(() => void setLanguage(before));

describe('the table of a car', () => {
  it('shows the car alone at first', () => {
    for (const line of compare(car('saola'), null)) {
      expect(line).toMatchObject({ change: '', verdict: '' });
      expect(line.was).toBe(line.share);
    }
  });

  it('says what the next one has more or less, and that a short sprint is a good one', () => {
    const lines = compare(car('trisao'), car('botot'));
    expect(lines[SPEED]).toMatchObject({ figure: '244', change: '+6', unit: ' km/h', verdict: 'better' });
    expect(lines[SPRINT]).toMatchObject({ figure: '4.8', change: '+0.9', unit: ' s', verdict: 'worse' });
    const back = compare(car('botot'), car('trisao'));
    expect(back[SPRINT].verdict).toBe('better');
    expect(back[SPEED].change).toMatch(/^[-\u2212]6$/);
  });

  it('writes numbers the Vietnamese way too', () => {
    setLanguage('vi');
    expect(compare(car('botot'), car('saola'))[SPRINT]).toMatchObject({ figure: '3,9', unit: ' giây' });
    setLanguage('en');
  });

  it('never calls a longer bar worse, for any two cars', () => {
    for (const a of VEHICLES) {
      for (const b of VEHICLES) {
        for (const { share, was, verdict } of compare(a, b)) {
          if (verdict === 'better') expect(share).toBeGreaterThan(was);
          if (verdict === 'worse') expect(share).toBeLessThan(was);
          if (verdict === '') expect(share).toBeCloseTo(was, 1);
        }
      }
    }
    expect(STATS).toHaveLength(4);
  });
});

describe('paints', () => {
  it('every car has its own first one', () => {
    expect(new Set(VEHICLES.map((v) => v.paintId)).size).toBe(VEHICLES.length);
    for (const v of VEHICLES) expect(PAINTS.some((p) => p.id === v.paintId), v.name).toBe(true);
  });

  it('has one that is earned, and that nobody starts with', () => {
    const earned = PAINTS.filter((p) => p.saola);
    expect(earned).toHaveLength(1);
    for (const v of VEHICLES) expect(v.paintId).not.toBe(earned[0].id);
    expect([0, 1, 2, 3, 9].map((times) => paintOpen(earned[0], { [SAOLA_PAGE]: times }))).toEqual([false, false, false, true, true]);
    expect(PAINTS.filter((p) => paintOpen(p, {}))).toHaveLength(PAINTS.length - 1);
    // It is a pearl. All others stay the colour that they are.
    const mix = (hex: string) => mixPaint(hex, { color: new Color(), metalness: 0, roughness: 0, flake: 0, edge: new Color(), pearl: 0 });
    for (const p of PAINTS) {
      const { pearl, edge, color } = mix(p.hex);
      expect([pearl, edge.equals(color)], p.id).toEqual(p.edge ? [1, false] : [0, true]);
    }
  });

  it('every car keeps the one the player gave it', () => {
    const selection = { ...DEFAULT_SELECTION };
    const paints: Record<string, string> = {};
    chooseCar(selection, paints, car('botot'));
    expect(selection).toMatchObject({ vehicleId: 'botot', paintId: car('botot').paintId });
    paints.botot = 'bac-suong';
    chooseCar(selection, paints, car('baogam'));
    expect(selection.paintId).toBe(car('baogam').paintId);
    chooseCar(selection, paints, car('botot'));
    expect(selection.paintId).toBe('bac-suong');
  });

  it('come back after a reload, also from a save of the time with one car', () => {
    const cells = new Map<string, string>();
    const storage = { getItem: (k: string) => cells.get(k) ?? null, setItem: (k: string, v: string) => void cells.set(k, v) };
    const save = new SaveData(storage);
    expect(save.paints).toEqual({});
    save.paints.trisao = 'tim-hoa-sim';
    save.save();
    expect(new SaveData(storage).paints).toEqual({ trisao: 'tim-hoa-sim' });

    const [key] = cells.keys();
    cells.set(key, JSON.stringify({ selection: { ...DEFAULT_SELECTION, vehicleId: 'saola', paintId: 'xanh-luc-bao' } }));
    expect(new SaveData(storage).paints).toEqual({ saola: 'xanh-luc-bao' });
    cells.set(key, JSON.stringify({ paints: { saola: 7, botot: 'vang-nang' }, selection: 3 }));
    expect(new SaveData(storage).paints).toEqual({ botot: 'vang-nang' });
  });
});
