import type { GameEventMap, GameEventName } from '../../core/types';
import type { EffectsFrame } from '../../effects/EffectsSystem';
import type { RaceManager } from '../../racing/RaceManager';
import type { Place, SessionFeature } from '../SessionFeatures';

/** Seconds before the line at which the paper goes up: the driver passes under it while it is in the air. */
const EARLY = 0.55;

const rnd = (a: number, b: number): number => a + (b - a) * Math.random();

/** Coloured paper from both sides of the gate for a driver who comes in, and more of it for the three on the podium. */
export class FinishPaper implements SessionFeature {
  private fired = true;
  private endless = true;
  private rank = 9;
  private me = -1;
  private calm = false;

  constructor(private readonly place: Place) {}

  start(race: RaceManager): void {
    this.fired = false;
    this.rank = 9;
    this.endless = race.config.mode === 'free';
  }

  onEvent<K extends GameEventName>(name: K, payload: GameEventMap[K]): void {
    if (name !== 'finish' || this.endless) return;
    const { vehicle, position } = payload as GameEventMap['finish'];
    if (vehicle !== this.me || position > 3 || this.calm) return;
    // The second salvo, once it is sure.
    this.fire(0.7, 9);
  }

  light(dt: number, { player, reducedMotion }: EffectsFrame): void {
    this.me = player.id;
    this.calm = reducedMotion;
    if (this.endless || reducedMotion || dt <= 0) return;
    const { length } = this.place.path.def;
    const left = length - player.s;
    // A replay comes past here again, and so does a race driven once more.
    if (left > 120) this.fired = false;
    if (this.fired || left > Math.max(6, player.speed * EARLY) || left < -20) return;
    this.fired = true;
    this.fire(this.rank <= 3 ? 1 : 0.6, 3);
  }

  update(_dt: number, race: RaceManager): void {
    this.rank = race.snapshot.position;
  }

  dispose(): void {
    // The paper belongs to the effects.
  }

  /** `beyond`: metres after the line. */
  private fire(share: number, beyond: number): void {
    const { path, effects, events } = this.place;
    events.emit('moment', { vehicle: this.me, kind: 'paper', force: share });
    const { debris } = effects.shared;
    const s = path.def.length + beyond;
    const heading = path.lookup(path.heading, s);
    const [ax, az] = [-Math.sin(heading), -Math.cos(heading)];
    const [rx, rz] = [Math.cos(heading), -Math.sin(heading)];
    const at = { x: 0, y: 0, z: 0 };
    const count = Math.round(debris.paper * share);
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? 1 : -1;
      const half = path.lookup(side > 0 ? path.halfRight : path.halfLeft, s);
      path.toWorld(s, side * (half + 0.6), at);
      const push = -side * rnd(1.5, 8.5);
      const on = rnd(-3, 7);
      debris.sheet(at.x, at.y + rnd(1.2, 2.2), at.z, rx * push + ax * on, rnd(5, 11), rz * push + az * on, s);
    }
  }
}
