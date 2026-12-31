import { afterEach, describe, expect, it, vi } from 'vitest';
import { Rumble } from '../../src/core/Rumble';
import type { Touch } from '../../src/host/Host';

type Effect = { strongMagnitude: number; weakMagnitude: number; duration: number };

function hands(kind: 'pad' | 'phone' | 'mute pad' | 'refusing pad') {
  const effects: Effect[] = [];
  const phone = { buzz: vi.fn<(touch: Touch) => void>(), hush: vi.fn() };
  const reset = vi.fn(() => Promise.resolve('complete'));
  const vibrationActuator = {
    reset,
    playEffect: (_: string, effect: Effect) => {
      if (kind === 'refusing pad') throw new Error('not allowed');
      effects.push({ ...effect });
      return Promise.reject(new Error('preempted'));
    },
  };
  const pad = kind === 'phone' ? null : ({ vibrationActuator: kind === 'mute pad' ? null : vibrationActuator } as unknown as Gamepad);
  const rumble = new Rumble(phone, () => pad);
  /** Drives on for `seconds` with something that is `near`. */
  const drive = (near: number, seconds: number): void => {
    for (let t = 0; t < seconds; t += 1 / 60) rumble.update(1 / 60, near);
  };
  return { rumble, effects, phone, reset, drive };
}

describe('what the hands feel', () => {
  afterEach(() => vi.restoreAllMocks());

  it('goes to the gamepad that is played on, and to the phone without one', () => {
    const pad = hands('pad');
    pad.rumble.knock('heavy');
    expect(pad.effects).toHaveLength(1);
    expect(pad.phone.buzz).not.toHaveBeenCalled();
    for (const kind of ['phone', 'mute pad'] as const) {
      const other = hands(kind);
      other.rumble.knock('heavy');
      expect(other.phone.buzz).toHaveBeenCalledWith('heavy');
    }
  });

  it('grows with what comes closer, and is silent while nothing does', () => {
    const { effects, drive } = hands('pad');
    drive(0, 2);
    expect(effects).toHaveLength(0);
    const most = [0.3, 0.6, 0.95].map((near) => {
      effects.length = 0;
      drive(near, 1);
      return Math.max(...effects.map((e) => e.strongMagnitude));
    });
    expect(most[0]).toBeLessThan(most[1]);
    expect(most[1]).toBeLessThan(most[2]);
    expect(most[2]).toBeLessThanOrEqual(1);
    // One effect takes over from the other without a gap, and the last one ends by itself.
    expect(effects.length).toBeGreaterThan(5);
    expect(effects.every((e) => e.duration > 100 && e.duration < 400)).toBe(true);

    const phone = hands('phone');
    const beats = [0.3, 0.95].map((near) => {
      phone.phone.buzz.mockClear();
      phone.drive(near, 4);
      return phone.phone.buzz.mock.calls.length;
    });
    expect(beats[1]).toBeGreaterThan(beats[0] * 1.4);
    expect(phone.phone.buzz).toHaveBeenLastCalledWith('heavy');
  });

  it('lets a hard knock come through what is there already', () => {
    const { rumble, effects, drive } = hands('pad');
    drive(0.4, 0.5);
    rumble.knock('heavy');
    const { length } = effects;
    drive(0.4, 0.2);
    expect(effects).toHaveLength(length);
    drive(0.4, 0.3);
    expect(effects.length).toBeGreaterThan(length);
  });

  it('feels the road with motors only, and a harder blow comes first', () => {
    const { rumble, effects } = hands('pad');
    const road = { strong: 0.1, weak: 0.3 };
    const roll = (seconds: number): void => {
      for (let t = 0; t < seconds; t += 1 / 60) rumble.update(1 / 60, 0, road);
    };
    roll(1);
    expect(effects.length).toBeGreaterThan(5);
    expect(effects.length).toBeLessThan(13);
    expect(effects.at(-1)).toMatchObject({ strongMagnitude: 0.1, weakMagnitude: 0.3 });
    // What comes closer and the road do not add up: the harder one counts.
    rumble.update(1, 0.9, road);
    expect(effects.at(-1)!.strongMagnitude).toBeCloseTo(0.7 * 0.81);
    expect(effects.at(-1)!.weakMagnitude).toBeCloseTo(0.35 * 0.9);

    rumble.knock('heavy');
    const { length } = effects;
    rumble.strike(0, 0.2, 40);
    roll(0.2);
    expect(effects).toHaveLength(length);
    roll(0.3);
    rumble.strike(0.25, 0.4, 140);
    expect(effects.at(-1)).toMatchObject({ strongMagnitude: 0.25, weakMagnitude: 0.4, duration: 140 });

    // A clean road is silent, and a phone has no motors for any of it.
    effects.length = 0;
    road.strong = road.weak = 0;
    roll(1);
    expect(effects).toHaveLength(0);
    const { rumble: other, phone } = hands('phone');
    other.strike(1, 1, 100);
    for (let i = 0; i < 60; i++) other.update(1 / 60, 0, { strong: 1, weak: 1 });
    expect(phone.buzz).not.toHaveBeenCalled();
  });

  it('stops at once, and does nothing when it is turned off', () => {
    const pad = hands('pad');
    pad.drive(0.9, 0.3);
    pad.rumble.stop();
    expect(pad.reset).toHaveBeenCalledTimes(1);
    pad.rumble.stop();
    expect(pad.reset).toHaveBeenCalledTimes(1);
    const phone = hands('phone');
    phone.drive(0.9, 0.3);
    phone.rumble.stop();
    expect(phone.phone.hush).toHaveBeenCalledTimes(1);
    for (const kind of ['pad', 'phone'] as const) {
      const off = hands(kind);
      off.rumble.on = false;
      off.rumble.knock('heavy');
      off.rumble.strike(1, 1, 100);
      off.drive(1, 1);
      expect(off.effects).toHaveLength(0);
      expect(off.phone.buzz).not.toHaveBeenCalled();
    }
  });

  it('never stops the race when a gamepad refuses', () => {
    const { rumble, drive } = hands('refusing pad');
    expect(() => {
      rumble.knock('light');
      drive(1, 0.5);
      rumble.stop();
    }).not.toThrow();
  });
});
