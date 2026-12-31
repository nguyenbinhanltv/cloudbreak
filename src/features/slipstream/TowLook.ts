import type { RaceManager } from '../../racing/RaceManager';
import type { Place, SessionFeature } from '../SessionFeatures';

/** In the wake of another car the view opens a little and the air rushes past, long before the speed itself tells. */
export class TowLook implements SessionFeature {
  constructor(private readonly place: Place) {}

  start(): void {
    this.show(0);
  }

  update(_dt: number, race: RaceManager, aside: boolean): void {
    this.show(aside ? 0 : (race.snapshot.condition?.tow ?? 0));
  }

  dispose(): void {
    this.show(0);
  }

  private show(tow: number): void {
    this.place.chase.draft = this.place.effects.rush = tow;
  }
}
