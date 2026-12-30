import { afterEach, describe, expect, it, vi } from 'vitest';
import { AngleSpring, Spring, wrapAngle } from '../../src/camera/springs';
import { EventBus } from '../../src/core/EventBus';
import { GameLoop } from '../../src/core/GameLoop';
import { DEFAULT_SETTINGS, SaveData } from '../../src/core/SaveData';

describe('springs', () => {
  it('reach the target without overshoot, whatever the frame rate', () => {
    for (const fps of [24, 60, 144]) {
      const spring = new Spring(0, 8);
      let highest = 0;
      for (let t = 0; t < 2; t += 1 / fps) highest = Math.max(highest, spring.update(1, 1 / fps));
      expect(highest).toBeLessThanOrEqual(1.0001);
      expect(spring.value).toBeCloseTo(1, 3);
    }
    const slow = new Spring(0, 8);
    const quick = new Spring(0, 8);
    for (let i = 0; i < 15; i++) slow.update(1, 1 / 30);
    for (let i = 0; i < 60; i++) quick.update(1, 1 / 120);
    expect(slow.value).toBeCloseTo(quick.value, 6);
  });

  it('hold still while the game is paused', () => {
    const spring = new Spring(3, 8);
    spring.velocity = 5;
    spring.update(10, 0);
    expect(spring.value).toBe(3);
    expect(spring.velocity).toBe(5);
  });

  it('turn the short way round', () => {
    const spring = new AngleSpring(3, 8);
    for (let i = 0; i < 200; i++) spring.update(-3, 1 / 60);
    expect(Math.abs(wrapAngle(spring.value + 3))).toBeLessThan(1e-3);
    expect(spring.value).toBeGreaterThan(3);
  });
});

describe('EventBus', () => {
  it('delivers to handlers and taps, and survives unsubscribing while delivering', () => {
    const bus = new EventBus();
    const seen: string[] = [];
    const off = bus.on('gear', () => {
      seen.push('once');
      off();
    });
    bus.on('gear', (e) => seen.push(`gear ${e.gear}`));
    bus.tap((name) => seen.push(name));
    bus.emit('gear', { vehicle: 0, gear: 3, up: true });
    bus.emit('gear', { vehicle: 0, gear: 4, up: true });
    expect(seen).toEqual(['once', 'gear 3', 'gear', 'gear 4', 'gear']);
  });
});

describe('GameLoop', () => {
  const run = (frames: number[], scale = 1) => {
    let steps = 0;
    const alphas: number[] = [];
    const loop = new GameLoop({ fixed: () => steps++, frame: (_dt, alpha) => alphas.push(alpha) });
    loop.timeScale = scale;
    for (const dt of frames) loop.advance(dt);
    return { steps, alphas };
  };

  it('takes the same number of steps for the same time at any frame rate', () => {
    for (const fps of [30, 60, 75, 144]) expect(Math.abs(run(Array(fps * 2).fill(1 / fps)).steps - 240)).toBeLessThanOrEqual(1);
  });

  it('reports how far the picture is between two steps', () => {
    for (const a of run(Array(50).fill(1 / 144)).alphas) {
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThan(1);
    }
  });

  it('stops with time scale 0 and never spirals after a long frame', () => {
    expect(run(Array(30).fill(1 / 60), 0).steps).toBe(0);
    expect(run([0.1, 0.1, 0.1]).steps).toBeLessThanOrEqual(48);
  });
});

describe('SaveData', () => {
  const memory = (initial?: string) => {
    let value = initial ?? null;
    return { getItem: () => value, setItem: (_k: string, v: string) => void (value = v), read: () => value };
  };
  afterEach(() => vi.restoreAllMocks());

  it('keeps records only when they are faster', () => {
    const save = new SaveData(memory());
    const run = (time: number) => save.submit('haivan', 'quick', { time, splits: [1], vehicleId: 'saola', date: '' });
    expect(run(90)).toEqual({ previous: null, isRecord: true });
    expect(run(95).isRecord).toBe(false);
    const third = run(80);
    expect(third.isRecord).toBe(true);
    expect(third.previous?.time).toBe(90);
    expect(save.record('haivan', 'quick')?.time).toBe(80);
    expect(save.record('haivan', 'timeTrial')).toBeNull();
  });

  it('ranks the drift challenge by points, not by time', () => {
    const save = new SaveData(memory());
    const run = (time: number, driftScore: number) => save.submit('haivan', 'drift', { time, splits: [1], vehicleId: 'saola', date: '', driftScore });
    expect(run(120, 4000).isRecord).toBe(true);
    expect(run(90, 3000).isRecord).toBe(false);
    expect(run(150, 5200)).toMatchObject({ isRecord: true, previous: { driftScore: 4000 } });
    expect(save.record('haivan', 'drift')?.driftScore).toBe(5200);
  });

  it('comes back after a reload', () => {
    const store = memory();
    const first = new SaveData(store);
    first.settings.volume.engine = 0.3;
    first.selection.opponents = 7;
    first.save();
    const second = new SaveData(store);
    expect(second.settings.volume.engine).toBe(0.3);
    expect(second.selection.opponents).toBe(7);
  });

  it('survives broken, old and hostile saves', () => {
    for (const text of ['', '{', 'null', '[]', '{"settings":5}', '{"settings":{"volume":"loud"},"records":{"haivan:quick":{"time":"x"}}}']) {
      const save = new SaveData(memory(text));
      expect(save.settings).toEqual(DEFAULT_SETTINGS);
      expect(save.record('haivan', 'quick')).toBeNull();
    }
  });

  it('remembers a weather the player chose for each track, and takes over the choice of an old save', () => {
    const store = memory(JSON.stringify({ selection: { trackId: 'haivan', weatherId: 'rainy-road' } }));
    const save = new SaveData(store);
    expect(save.weathers).toEqual({ haivan: 'rainy-road' });
    save.weathers.khaupha = 'golden-sunrise';
    save.save();
    expect(new SaveData(store).weathers).toEqual({ haivan: 'rainy-road', khaupha: 'golden-sunrise' });
    // A player who never chose anything has no weather of his own, and no broken one either.
    expect(new SaveData(memory()).weathers).toEqual({});
    expect(new SaveData(memory('{"weathers":{"haivan":7,"khaupha":"rainy-road"}}')).weathers).toEqual({ khaupha: 'rainy-road' });
  });

  it('does not touch the defaults and works without storage', () => {
    const save = new SaveData(null);
    save.settings.volume.master = 0;
    save.settings.controls.touch = true;
    save.save();
    expect(DEFAULT_SETTINGS.volume.master).toBeGreaterThan(0);
    expect(DEFAULT_SETTINGS.controls.touch).toBeNull();
  });

  it('repairs values that no menu could have set', () => {
    const stored = {
      settings: { quality: 'insane', volume: { master: 7 }, camera: { fov: 0, distance: -3 }, controls: { touch: 'yes', steerAssist: 1e9 }, reducedMotion: 'much' },
      records: { 'haivan:drift': { time: 80, splits: [], driftScore: 'many' }, 'haivan:quick': { time: 80, splits: [null] } },
    };
    const save = new SaveData({ getItem: () => JSON.stringify(stored), setItem: () => undefined });
    expect(save.settings.quality).toBe('auto');
    expect(save.settings.volume.master).toBe(1);
    expect(save.settings.camera).toMatchObject({ fov: 0.8, distance: 0.7 });
    expect(save.settings.controls).toMatchObject({ touch: null, steerAssist: 1 });
    expect(save.settings.reducedMotion).toBeNull();
    expect(save.record('haivan', 'drift')).toBeNull();
    expect(save.record('haivan', 'quick')).toBeNull();
  });

  it('leaves the settings of another tab alone unless they were changed here', () => {
    let file: string | null = null;
    const storage = { getItem: () => file, setItem: (_: string, text: string) => void (file = text) };
    const old = new SaveData(storage);
    const recent = new SaveData(storage);
    recent.settings.volume.master = 0.1;
    recent.save();
    old.save();
    expect(new SaveData(storage).settings.volume.master).toBe(0.1);
    old.settings.volume.master = 0.5;
    old.save();
    recent.save();
    expect(new SaveData(storage).settings.volume.master).toBe(0.5);
  });

  it('keeps the records of another tab', () => {
    let file: string | null = null;
    const storage = { getItem: () => file, setItem: (_: string, text: string) => void (file = text) };
    const run = (time: number, driftScore?: number) => ({ time, splits: [], vehicleId: 'saola', date: '', ...(driftScore === undefined ? {} : { driftScore }) });
    const a = new SaveData(storage);
    const b = new SaveData(storage);
    b.submit('haivan', 'timeTrial', run(95));
    a.submit('haivan', 'timeTrial', run(90));
    expect(b.submit('haivan', 'timeTrial', run(92)).isRecord).toBe(false);
    a.submit('haivan', 'drift', run(120, 2000));
    b.save();
    const after = new SaveData(storage);
    expect(after.record('haivan', 'timeTrial')?.time).toBe(90);
    expect(after.record('haivan', 'drift')?.driftScore).toBe(2000);
  });
});
