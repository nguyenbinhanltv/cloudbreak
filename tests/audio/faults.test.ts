/** What must not silence the game for long: a synth that throws, a script that does not arrive, a clock that stands still. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '../../src/audio/AudioManager';
import type { EngineKind } from '../../src/audio/dsp/engineProfiles';
import { SoundBank } from '../../src/audio/SoundBank';
import { Stage } from './scenarios';
import { StandIn, type Fault } from './standin';

const SECOND = 1000;
let page: EventTarget & { hidden: boolean };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  // The short sounds play no part here, and computing them takes time.
  vi.stubGlobal('Worker', class { postMessage(): void {} terminate(): void {} });
  vi.stubGlobal('window', globalThis);
  page = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('document', page);
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('removeEventListener', () => undefined);
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A car under way with everything that is heard around it. */
class Drive {
  readonly ctx: StandIn;
  readonly audio: AudioManager;
  stage!: Stage;

  constructor(live = false, prepare?: (ctx: StandIn) => void) {
    this.ctx = new StandIn(live);
    prepare?.(this.ctx);
    this.audio = new AudioManager({ context: () => this.ctx as unknown as BaseAudioContext });
  }

  start(rivals = 0, engine?: EngineKind): void {
    this.audio.startRace(rivals, engine);
    this.stage = new Stage(this.audio, rivals);
    this.stage.player.roll(40);
  }

  /** Frames of the page and blocks of the audio thread in turns. */
  async run(seconds: number): Promise<void> {
    for (let t = 0; t < seconds; t += 1 / 30) {
      this.stage?.player.drive(1 / 30, 1);
      this.stage?.step(1 / 30);
      this.ctx.play(1 / 30);
      await vi.advanceTimersByTimeAsync(SECOND / 30);
    }
  }
}

const throws = (name: string, when: 'built' | 'playing', left: number): Fault => ({ name, when, left });

describe('a synth that stops after an error', () => {
  it.each([['vn-engine', 'built'], ['vn-engine', 'playing'], ['vn-road', 'playing'], ['vn-rival', 'playing']] as const)('%s, when %s: is back within moments, twice if need be', async (name, when) => {
    const { ctx, audio } = await rolling(when === 'built' ? throws(name, when, 2) : null);
    if (when === 'playing') {
      expect(ctx.heard(name)[0].level).toBeGreaterThan(1e-3);
      ctx.fault = throws(name, when, 2);
      ctx.play(0.01);
      expect(ctx.heard(name)).toHaveLength(0);
    }
    await run(0.4);
    expect(ctx.fault!.left).toBe(0);
    const [synth] = ctx.heard(name);
    expect(synth.level).toBeGreaterThan(1e-3);
    // It knows at once what the car is doing.
    if (name === 'vn-engine') expect(synth.value('rpm')).toBeCloseTo(drive.stage.player.rpm, 1);
    // One of a kind, and all of them end with the race.
    expect(ctx.heard(name)).toHaveLength(1);
    audio.stopRace();
    await run(1);
    expect(ctx.synths.filter((s) => s.alive && s.name !== 'vn-master' && s.name !== 'vn-ambience')).toHaveLength(0);
  });

  it('is tried again now and then as long as it keeps failing, and never in vain', async () => {
    const { ctx } = await rolling(throws('vn-engine', 'built', 6));
    const built = (): number => ctx.synths.filter((s) => s.name === 'vn-engine').length;
    await run(0.5);
    expect(built()).toBe(3);
    await run(14);
    expect(built()).toBeLessThan(8);
    expect(ctx.heard('vn-engine')[0].level).toBeGreaterThan(1e-3);
    expect(vi.mocked(console.info).mock.calls.length).toBeLessThanOrEqual(2);
  });

  it('is not built again once its race is over', async () => {
    const { ctx, audio } = await rolling(null);
    ctx.fault = throws('vn-engine', 'playing', 1);
    ctx.play(0.01);
    audio.stopRace();
    await run(6);
    expect(ctx.synths.filter((s) => s.name === 'vn-engine')).toHaveLength(1);
  });

  it('stops by itself when it no longer puts out numbers', async () => {
    const { ctx } = await rolling(null);
    const [engine] = ctx.heard('vn-engine');
    const { synth } = await poison(engine);
    expect(synth).toBe(false);
    await run(0.3);
    expect(ctx.heard('vn-engine')[0].level).toBeGreaterThan(1e-3);
  });

  it('the ambience comes back too, and keeps resting while nobody hears it', async () => {
    const { ctx, audio } = await rolling(null);
    ctx.fault = throws('vn-ambience', 'playing', 1);
    await run(1.5);
    expect(ctx.heard('vn-ambience')[0].level).toBeGreaterThan(1e-4);
    audio.stopRace();
    await run(1.5);
    ctx.fault = throws('vn-ambience', 'playing', 1);
    await run(0.5);
    expect(ctx.heard('vn-ambience')).toHaveLength(1);
    expect(ctx.heard('vn-ambience')[0].value('run')).toBe(0);
  });

  it('without the limiter everything still reaches the loudspeaker', async () => {
    const { ctx } = await rolling(null);
    const through = (): string[] => ctx.heard('vn-master').map((s) => s.name);
    for (const left of [1, 1, 5]) {
      ctx.fault = throws('vn-master', 'playing', left);
      await run(0.2);
      expect(ctx.heard('vn-engine')).toHaveLength(1);
    }
    // After the third time the compressor of the browser takes over for good.
    expect(through()).toHaveLength(0);
    expect(ctx.synths.filter((s) => s.name === 'vn-master')).toHaveLength(3);
  });

  it('an engine nobody knows sounds like the V8', async () => {
    const { ctx } = await rolling(null, 'nope' as EngineKind);
    await run(0.3);
    expect(ctx.heard('vn-engine')[0].level).toBeGreaterThan(1e-3);
    expect(ctx.synths.filter((s) => s.name === 'vn-engine')).toHaveLength(1);
  });

  it('a value of the car that is not a number changes nothing', async () => {
    const { ctx } = await rolling(null);
    const [engine] = ctx.heard('vn-engine');
    const before = engine.value('rpm');
    drive.stage.player.rpm = drive.stage.player.speed = NaN;
    expect(() => drive.audio.update(1 / 60, drive.stage.frame)).not.toThrow();
    expect(engine.value('rpm')).toBe(before);
  });

  let drive: Drive;
  const run = (seconds: number): Promise<void> => drive.run(seconds);
  const rolling = async (fault: Fault, engine?: EngineKind): Promise<Drive> => {
    drive = new Drive();
    drive.ctx.fault = fault;
    await drive.audio.unlock();
    drive.start(1, engine);
    if (!fault) await run(0.5);
    return drive;
  };
  /** Puts a value that is not a number where the synth keeps its state. */
  const poison = async (node: { alive: boolean }): Promise<{ synth: boolean }> => {
    const inside = node as unknown as { processor: { render: (i: unknown, o: Float32Array[][], c: unknown) => void } };
    const { render } = inside.processor;
    inside.processor.render = (i, o, c) => { render(i, o, c); o[0][0].fill(NaN); };
    drive.ctx.play(0.01);
    return { synth: node.alive };
  };
});

describe('the script of the synths does not arrive', () => {
  it('is asked for again under another address, and joins the race that is on', async () => {
    const drive = new Drive(false, (ctx) => { ctx.offline = 2; });
    await drive.audio.unlock();
    drive.start();
    await drive.run(0.5);
    expect(drive.ctx.synths).toHaveLength(0);
    await drive.run(5);
    expect(new Set(drive.ctx.asked).size).toBe(3);
    expect(drive.ctx.heard('vn-engine')[0].level).toBeGreaterThan(1e-3);
    expect(drive.ctx.heard('vn-master')).toHaveLength(1);
  });

  it('gets a new round of attempts with every race, but no endless ones', async () => {
    const drive = new Drive(false, (ctx) => { ctx.offline = 5; });
    await drive.audio.unlock();
    await drive.run(60);
    expect(drive.ctx.asked).toHaveLength(4);
    drive.start();
    await drive.run(3);
    expect(drive.ctx.heard('vn-engine')).toHaveLength(1);
  });
});

describe('a context that sleeps', () => {
  it('is woken again when the system stops it while the page stays in view', async () => {
    const drive = new Drive(true);
    await drive.audio.unlock();
    drive.start();
    await drive.run(0.5);
    const { ctx } = drive;
    ctx.state = 'suspended';
    await drive.run(2.2);
    expect(ctx.state).toBe('running');
  });

  it('is started anew when its clock stands although it says it runs', async () => {
    const drive = new Drive(true);
    await drive.audio.unlock();
    drive.start();
    await drive.run(0.5);
    const { ctx } = drive;
    const suspend = vi.spyOn(ctx, 'suspend');
    ctx.play = () => undefined;
    await drive.run(2.2);
    expect(suspend).toHaveBeenCalled();
    expect(ctx.state).toBe('running');
  });

  it('sleeps when the page was hidden before the sounds were ready', async () => {
    const drive = new Drive(true);
    drive.audio.menuAmbience(true);
    const ready = drive.audio.unlock();
    page.hidden = true;
    page.dispatchEvent(new Event('visibilitychange'));
    await ready;
    await vi.advanceTimersByTimeAsync(500);
    expect(drive.ctx.state).toBe('suspended');
    page.hidden = false;
    page.dispatchEvent(new Event('visibilitychange'));
    expect(drive.ctx.state).toBe('running');
  });
});

describe('short sounds', () => {
  it("a distant crash does not swallow the player's own", async () => {
    const drive = new Drive();
    await drive.audio.unlock();
    drive.start(2);
    drive.stage.rivals[0].s = 140;
    await drive.run(0.1);
    const play = vi.spyOn(SoundBank.prototype, 'play');
    const hit = (vehicle: number, impact: number): void => {
      const { stage } = drive;
      const { position } = vehicle ? stage.rivals[vehicle - 1] : stage.player;
      stage.emit('collision', { vehicle, other: null, kind: 'barrier', impact, point: position, normal: position });
    };
    hit(1, 8);
    drive.ctx.play(0.05);
    hit(0, 9);
    expect(play).toHaveBeenCalledTimes(2);
    // Dragged along a wall: the small ones that follow at once stay silent.
    hit(0, 5);
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('a checkpoint is heard at once, however many rewards are waiting', async () => {
    const drive = new Drive();
    await drive.audio.unlock();
    drive.start();
    await drive.run(0.1);
    const play = vi.spyOn(SoundBank.prototype, 'play');
    for (const kind of ['drift', 'cleanExit', 'overtake', 'nearMiss', 'overtake'] as const) drive.stage.emit('reward', { vehicle: 0, kind, energy: 1, value: 1 });
    drive.stage.emit('checkpoint', { index: 1, total: 6, time: 33, delta: null });
    expect(play.mock.calls.find(([name]) => name === 'checkpoint')?.[2]).toMatchObject({ delay: 0, signal: true });
  });

  it('are computed on the page when the worker gives no sign of life', async () => {
    const bank = new SoundBank(new StandIn() as unknown as BaseAudioContext);
    await vi.advanceTimersByTimeAsync(9 * SECOND);
    expect(bank.get('count')).toBeUndefined();
    await vi.advanceTimersByTimeAsync(2 * SECOND);
    await bank.loaded;
    expect(bank.get('count')).toBeDefined();
  });
});

describe('the context of the device', () => {
  /** Every context the page asks for, with the rate it asked for. */
  const asked = async (light: boolean, phone: boolean, refuses = false): Promise<AudioContextOptions[]> => {
    const options: AudioContextOptions[] = [];
    vi.stubGlobal('matchMedia', () => ({ matches: phone }));
    vi.stubGlobal('AudioContext', class extends StandIn {
      constructor(o: AudioContextOptions) {
        super(true);
        options.push(o);
        if (refuses && o.sampleRate) throw new DOMException('no such rate', 'NotSupportedError');
      }
    });
    const audio = new AudioManager({ light: () => light });
    await audio.unlock();
    expect(() => audio.ui('select')).not.toThrow();
    audio.dispose();
    return options;
  };

  it('computes fewer samples on Low, with a longer buffer on a phone', async () => {
    expect(await asked(true, true)).toEqual([{ latencyHint: 'balanced', sampleRate: 32000 }]);
    expect(await asked(false, false)).toEqual([{ latencyHint: 'interactive' }]);
  });

  it('takes the rate of the device where the lower one is refused', async () => {
    expect(await asked(true, true, true)).toEqual([{ latencyHint: 'balanced', sampleRate: 32000 }, { latencyHint: 'balanced' }]);
  });
});
