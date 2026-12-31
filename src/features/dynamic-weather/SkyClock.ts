import type { RaceConfig } from '../../core/types';
import { forecastOf, type Forecast } from './changes';

/** The race may leap: what is left of it after the finish is played in one go. The sky then only hurries, this many times. */
const HURRY = 4;
/** Seconds that no picture takes, however slow the machine. */
const STEP = 0.25;

/** The weather that is shown. It follows the race clock, but nobody ever sees it jump. */
export class SkyClock {
  private shown = NaN;

  private constructor(private readonly forecast: Forecast) {}

  /** One for every race, so that each begins under the first sky. Null for a weather that stays. */
  static of(config: RaceConfig): SkyClock | null {
    const forecast = forecastOf(config.weatherId, config.draw);
    return forecast && new SkyClock(forecast);
  }

  /** Somebody pulls a replay to another moment: the sky is there at once. */
  leap(): void {
    this.shown = NaN;
  }

  /** `real`: seconds since the last picture. */
  at(time: number, real: number): Forecast {
    const ahead = time - this.shown;
    this.shown = ahead > STEP ? this.shown + Math.min(ahead, Math.max(real * HURRY, STEP / 60)) : time;
    return this.forecast.at(this.shown);
  }
}
