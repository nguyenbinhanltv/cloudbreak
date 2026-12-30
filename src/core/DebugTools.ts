import { headingOf } from '../camera/ChaseCamera';
import { TRACKS } from '../config/GameConfig';
import { hasWorld } from '../tracks/worlds';
import type { Game } from './Game';
import type { RaceConfig, RawInput } from './types';

/**
 * Test handle, loaded only when the address contains `?debug`. Automated checks use it to reach any moment of a race
 * and to step the game by hand. It drives the same code as a player does.
 */
export function installDebugTools(game: Game): void {
  const race = (): NonNullable<Game['session']>['race'] => game.session!.race;
  const tools = {
    game,
    stage: () => (game.paused ? 'paused' : game.stage),
    /** The definition of a track, by default of the one being driven. */
    road: (trackId = game.session?.path.def.id) => TRACKS.find((t) => t.id === trackId),
    /** Resolves once the race can be driven (after the countdown when `go` is set). */
    async race(config: Partial<RaceConfig> = {}, go = true): Promise<void> {
      // Another track comes with its own weather unless one is named.
      await game.startRace({ ...game.save.selection, ...(config.trackId ? { weatherId: '' } : null), ...config });
      if (config.trackId && game.session?.path.def.id !== config.trackId) throw new Error(`Track ${config.trackId} has no world yet, or loading it failed.`);
      tools.skip();
      if (go) tools.step(3.6);
    },
    skip(): void {
      if (game.stage === 'intro') game.session!.cinematic.skip();
      game.loop.advance(1 / 60);
    },
    hold(): void {
      game.loop.stop();
    },
    run(): void {
      game.loop.start();
    },
    /** Advances game and picture by hand in 60 Hz frames. */
    step(seconds: number, input?: Partial<RawInput>): void {
      const read = game.input.read;
      if (input) {
        game.input.read = (out) => Object.assign(read.call(game.input, out), input);
      }
      for (let i = 0; i < Math.round(seconds * 60); i++) game.loop.advance(1 / 60);
      game.input.read = read;
    },
    /** Lets the computer drive the player's car. */
    auto(on = true): void {
      race().autoDrive = on;
    },
    /** Puts the player's car somewhere at a speed in km/h. */
    place(s: number, d = 0, kmh = 0): void {
      const { player } = race();
      player.reset(s, d, kmh / 3.6);
      player.interpolate(1);
      game.session!.chase.snap();
    },
    /**
     * Steps until the player's car reaches station `s` or `limit` seconds have passed. Only the last second and a half
     * is drawn: enough for smoke, reflections and the shadow to settle.
     */
    until(s: number, limit = 120): number {
      let t = 0;
      if (game.stage !== 'race' || game.paused) throw new Error(`Nobody drives while the game is in "${tools.stage()}".`);
      const session = game.session! as { render(real: number): void };
      const { render } = session;
      session.render = () => undefined;
      while (race().player.telemetry.s < s && t < limit) {
        const me = race().player.telemetry;
        if (s - me.s < me.speed * 1.5 || t > limit - 1.5) session.render = render;
        game.loop.advance(1 / 60);
        t += 1 / 60;
      }
      delete (session as Partial<typeof session>).render;
      return t;
    },
    /** What the graphics card holds, and the script memory in megabytes where the browser tells. */
    memory() {
      const { memory, programs } = game.renderer.gl.info;
      const heap = (performance as { memory?: { usedJSHeapSize: number } }).memory;
      return { textures: memory.textures, geometries: memory.geometries, programs: programs?.length ?? 0, heap: heap && Math.round(heap.usedJSHeapSize / 1e6) };
    },
    /**
     * Drives a little on one track after the other, several times round, and reports the memory after each race. The same
     * track has to need the same every time: numbers that climb from round to round are a leak.
     * With no tracks named, all that have a world; with only one, two weathers take turns, which also builds the world anew.
     */
    async cycle(rounds = 3, trackIds: readonly string[] = TRACKS.map((t) => t.id).filter(hasWorld)): Promise<object[]> {
      const list = trackIds.length > 1 ? trackIds.map((trackId) => ({ trackId, weatherId: '' })) : ['golden-sunrise', 'rainy-road'].map((weatherId) => ({ trackId: trackIds[0], weatherId }));
      const report: object[] = [];
      for (let round = 1; round <= rounds; round++) {
        for (const race of list) {
          await tools.race(race);
          tools.auto();
          tools.step(1);
          report.push({ round, ...race, ...tools.memory() });
        }
      }
      return report;
    },
    state() {
      const r = game.session?.race;
      const t = r?.player.telemetry;
      const info = game.renderer.gl.info;
      return {
        stage: tools.stage(),
        phase: r?.phase,
        time: r?.time,
        s: t?.s, d: t?.d, kmh: (t?.speed ?? 0) * 3.6, slip: ((t?.slipAngle ?? 0) * 180) / Math.PI, energy: t?.energy, boost: t?.boostLevel,
        heading: t ? headingOf(t.quaternion) : 0,
        grounded: t?.grounded, drifting: t?.drifting,
        order: r?.entries.map((e) => `${e.position}:${e.name}@${e.vehicle.telemetry.s.toFixed(0)}`),
        calls: info.render.calls, triangles: info.render.triangles, textures: info.memory.textures, geometries: info.memory.geometries,
        programs: info.programs?.length, gpuMs: game.renderer.gpuMs, frameMs: game.loop.frameTime * 1000, pixelRatio: game.renderer.pixelRatio,
      };
    },
  };
  Object.assign(window, { vetnang: tools });
}
