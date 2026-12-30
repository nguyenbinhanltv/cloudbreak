import { describe, expect, it } from 'vitest';
import { AudioManager } from '../../src/audio/AudioManager';
import { behindHill } from '../../src/audio/EngineAudio';
import { PLACES } from './places';
import { Rehearsal } from './rehearsal';
import { SCENARIOS, Stage } from './scenarios';

describe('AudioManager without any audio support', () => {
  it('lets the game run through every scene and never throws', async () => {
    // Node has no AudioContext at all, which is the worst case a browser could offer.
    expect(typeof globalThis.AudioContext).toBe('undefined');
    for (const [name, scene] of Object.entries(SCENARIOS)) {
      const audio = new AudioManager();
      audio.setVolumes({ master: 1, engine: 0.5, effects: 0, ambience: 1 });
      if (name !== 'pause') await expect(audio.unlock()).resolves.toBeUndefined();
      if (scene.begin) scene.begin(audio);
      else audio.startRace(scene.rivals ?? 0);
      const stage = new Stage(audio, scene.rivals ?? 0);
      for (let t = 0; t < scene.seconds; t += 1 / 60) {
        scene.run(stage, t, 1 / 60);
        stage.step(1 / 60);
      }
      audio.ui('select');
      audio.menuAmbience(true);
      audio.stopRace();
      audio.dispose();
      audio.dispose();
      await audio.unlock();
    }
  });

  it('follows a real race from the intro to the menu', () => {
    const game = new Rehearsal(new AudioManager(), 3);
    for (let t = 0; t < 240 && game.stage !== 'menu'; t += 1 / 60) game.step(1 / 60);
    expect(game.stage).toBe('menu');
    for (const name of ['countdown', 'race:start', 'gear', 'checkpoint', 'zone', 'finish']) {
      expect(game.events.some((e) => e.includes(` ${name} `)), name).toBe(true);
    }
  });

  it('follows a race over any other track', () => {
    for (const place of Object.values(PLACES)) {
      const game = new Rehearsal(new AudioManager(), 3, place);
      for (let t = 0; t < 40; t += 1 / 60) game.step(1 / 60);
      expect(game.stage).toBe('race');
    }
  });
});

describe('a rival on another leg of the road', () => {
  it('is hidden by the hill, one on the same stretch is not', () => {
    expect(behindHill(30, 29)).toBe(0);
    // Round a wide bend the way is a little longer than the look.
    expect(behindHill(150, 120)).toBe(0);
    expect(behindHill(330, 58)).toBe(1);
  });
});
