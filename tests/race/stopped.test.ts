import { describe, expect, it } from 'vitest';
import { TRACKS } from '../../src/config/GameConfig';
import { EventBus } from '../../src/core/EventBus';
import { DEFAULT_SELECTION, DEFAULT_SETTINGS } from '../../src/core/SaveData';
import type { Difficulty, RawInput } from '../../src/core/types';
import { RaceManager } from '../../src/racing/RaceManager';
import { overlaps } from '../../src/vehicle/Vehicle';
import { RoadPath } from '../../src/world/RoadPath';
import { launch } from '../../tools/sim-kit';

const REST: RawInput = { throttle: 0, brake: 0, steer: 0, analogSteer: false, drift: false, nitro: false };
const STEP = 1 / 120;

function start(trackId: string, difficulty: Difficulty, opponents: number) {
  const path = new RoadPath(TRACKS.find((t) => t.id === trackId)!);
  const events = new EventBus();
  const race = new RaceManager(path, events, { ...DEFAULT_SELECTION, trackId, difficulty, opponents }, DEFAULT_SETTINGS, null);
  race.startCountdown();
  while (race.time < 0) race.fixed(STEP, REST);
  return { race, events, rivals: race.entries.filter((e) => e.ai).map((e) => e.vehicle.physics) };
}

describe('a player who has stopped on the road', () => {
  // Places where rivals used to arrive at up to 50 m/s, or stayed behind him for good.
  it.each([
    ['haivan', 'expert', 2700, 0, 0],
    ['haivan', 'normal', 2700, 90, 3],
    ['mapileng', 'normal', 1300, 0, 3],
    ['oquyho', 'expert', 1176, 0, 3],
    ['khaupha', 'expert', 885, 90, 3],
    ['ngoanmuc', 'normal', 1583, 90, 3],
    ['vinhhy', 'normal', 700, 90, 0],
  ] as const)('is seen and passed by all seven: %s, %s, s %i, turned by %i degrees, %i m beside the middle', (id, difficulty, s, yaw, d) => {
    const { race, events, rivals } = start(id, difficulty, 7);
    let hardest = 0;
    events.on('collision', (e) => {
      if (e.kind === 'vehicle' && (e.vehicle === race.player.id || e.other === race.player.id)) hardest = Math.max(hardest, e.impact);
    });
    race.player.reset(s, d);
    launch(race.player, yaw, 0);
    let first = Infinity;
    while (race.time < 150 && rivals.some((r) => r.s < s + 40)) {
      race.fixed(STEP, REST);
      if (rivals.some((r) => r.s > s)) first = Math.min(first, race.time);
    }
    expect(rivals.filter((r) => r.s < s + 40)).toHaveLength(0);
    expect(race.time - first).toBeLessThan(45);
    expect(hardest).toBeLessThan(12);
  });
});

describe('the protection after a reset', () => {
  it('lasts until the car is clear of the others, so that nobody is thrown aside', () => {
    const { race, rivals: [rival] } = start('mapileng', 'normal', 1);
    const me = race.player.physics;
    while (race.time < 25) race.fixed(STEP, REST);
    // The rival stands where the player comes back.
    race.respawnPlayer();
    const other = race.entries[0].vehicle;
    const ghost = (): number => race.entries[1].ghost;
    let jump = 0;
    for (let t = 0; t < 4; t += STEP) {
      other.reset(me.s + 0.8, me.d + 0.5);
      const x = me.x;
      const z = me.z;
      race.fixed(STEP, { ...REST, brake: me.forwardSpeed > 0.5 ? 1 : 0 });
      jump = Math.max(jump, Math.hypot(me.x - x, me.z - z));
    }
    expect(overlaps(me, rival)).toBe(true);
    expect(jump).toBeLessThan(0.1);
    expect(ghost()).toBeGreaterThan(0);
    other.reset(me.s + 60, 0);
    for (let t = 0; t < 0.1; t += STEP) race.fixed(STEP, REST);
    expect(ghost()).toBe(0);
  });
});
