import type { Rumble, Shake } from '../../core/Rumble';
import type { GameEventMap, GameEventName, VehicleId, VehicleTelemetry } from '../../core/types';

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** What the road and the tyres do to the hands, as long as it lasts. */
export function shakeOf(car: VehicleTelemetry, out: Shake): Shake {
  const pace = clamp01(car.speed / 45);
  const { wheels } = car;
  let slip = 0;
  for (let i = 0; i < 4; i++) if (wheels[i].contact) slip = Math.max(slip, wheels[i].slip);
  const verge = car.surface === 'shoulder' ? pace : 0;
  const rub = car.scraping * (0.4 + 0.6 * pace);
  out.strong = Math.max(0.1 * verge, 0.3 * rub);
  out.weak = Math.max(0.25 * verge, 0.4 * rub, 0.35 * clamp01((slip - 0.3) / 0.7) * clamp01(car.speed / 12), car.boostLevel > 0 ? 0.05 + 0.03 * car.boostLevel : 0);
  return out;
}

/** What a gamepad feels of the car beyond the knocks that everybody gets: the road, sliding tyres, gears and the boost. */
export class CarFeel {
  private readonly now: Shake = { strong: 0, weak: 0 };

  constructor(private readonly rumble: Pick<Rumble, 'strike'>) {}

  onEvent<K extends GameEventName>(name: K, payload: GameEventMap[K], me: VehicleId | undefined): void {
    if (!('vehicle' in payload) || payload.vehicle !== me) return;
    if (name === 'gear') {
      if ((payload as GameEventMap['gear']).up) this.rumble.strike(0, 0.2, 40);
    } else if (name === 'boost:start' || name === 'boost:level') this.rumble.strike(0.25, 0.4, 140);
  }

  /** What lasts. Nothing before the start. */
  of(race: { phase: string; player: { telemetry: VehicleTelemetry } }): Shake {
    const { now } = this;
    if (race.phase === 'racing') return shakeOf(race.player.telemetry, now);
    now.strong = now.weak = 0;
    return now;
  }
}
