import type { RaceConfig } from '../../core/types';
import type { OpponentAI } from '../../racing/OpponentAI';
import type { Vehicle } from '../../vehicle/Vehicle';
import type { RoadPath } from '../../world/RoadPath';
import { DAMP, forecastOf, type Forecast } from './changes';

/** The road under rain that comes up: how wet it is now, and what that costs. It lives on the race clock. */
export class RoadWeather {
  /** The wetness of the zones times this is that of the road. */
  private soak: number;
  private raining = false;

  private constructor(private readonly path: RoadPath, private readonly forecast: Forecast, private readonly start: number) {
    this.soak = start;
  }

  /** Null for a road that stays as it is. `soak` is that of the start, see soakOf(). */
  static of(config: RaceConfig, path: RoadPath, soak: number): RoadWeather | null {
    const forecast = forecastOf(config.weatherId, config.draw);
    return forecast?.change.kind === 'rain' ? new RoadWeather(path, forecast, soak) : null;
  }

  wetnessAt(s: number): number {
    return this.zone(s, this.soak);
  }

  /** True once, when the first drops fall. */
  update(time: number, field: readonly { vehicle: Vehicle; ai: OpponentAI | null }[]): boolean {
    const { rain, wet } = this.forecast.at(time);
    this.soak = (this.start / DAMP) * wet;
    for (const { vehicle, ai } of field) if (ai) ai.road = this.paceOf(vehicle);
    const first = rain > 0 && !this.raining;
    this.raining = rain > 0;
    return first;
  }

  /** Share of the speed in a bend that is left of what it was at the start, where a car is. */
  paceOf({ physics, spec }: Vehicle): number {
    const { wetLoss } = spec.tuning.grip;
    return Math.sqrt((1 - wetLoss * this.zone(physics.s, this.soak)) / (1 - wetLoss * this.zone(physics.s, this.start)));
  }

  private zone(s: number, soak: number): number {
    return Math.min(1, this.path.lookup(this.path.wetness, s) * soak);
  }
}
