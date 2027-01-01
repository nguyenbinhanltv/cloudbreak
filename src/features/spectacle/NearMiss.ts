import type { GameEventMap, GameEventName } from '../../core/types';
import type { EffectsFrame } from '../../effects/EffectsSystem';
import type { Place, SessionFeature } from '../SessionFeatures';

const LASTS = 0.55;

/** Another car passes within a hand's breadth: a gust on that side of the picture only, and the view flinches away from it. */
export class NearMiss implements SessionFeature {
  private left = 0;
  private asked = false;
  private side = 0;
  private me = -1;

  constructor(private readonly place: Place) {}

  start(): void {
    this.left = 0;
    this.asked = false;
  }

  onEvent<K extends GameEventName>(name: K, payload: GameEventMap[K]): void {
    if (name !== 'reward') return;
    const { kind, vehicle } = payload as GameEventMap['reward'];
    if ((kind === 'nearMiss' || kind === 'overtake') && vehicle === this.me) this.asked = true;
  }

  light(dt: number, { player, vehicles, reducedMotion }: EffectsFrame): void {
    this.me = player.id;
    if (this.asked) {
      this.asked = false;
      let least = 14;
      for (const car of vehicles) {
        const far = Math.abs(car.s - player.s);
        if (car === player || far >= least) continue;
        least = far;
        this.side = car.d > player.d ? 1 : -1;
      }
      if (least < 14 && !reducedMotion) {
        this.left = LASTS;
        this.place.chase.flinch(-this.side);
      }
    }
    this.left = Math.max(0, this.left - dt);
    const t = this.left / LASTS;
    this.place.effects.gust = this.side * t * Math.min(1, (1 - t) * 8);
  }

  update(): void {
    // All of it happens in light().
  }

  dispose(): void {
    this.place.effects.gust = 0;
  }
}
