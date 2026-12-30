import { VEHICLES, type VehicleSpec } from '../config/VehicleConfig';
import { assignCars } from './Championship';

let cars: Record<string, string> | null = null;

/** The car a driver sits in when nothing else is said: one that suits him, the same in every race and in the championship. */
export function carFor(driver: string): VehicleSpec {
  cars ??= assignCars(VEHICLES);
  return VEHICLES.find((v) => v.id === cars![driver]) ?? VEHICLES[0];
}

/** Puts the drivers in an order in which every car comes once before one comes twice. The player's counts as the first. */
export function mixField<T extends { id: string }>(drivers: readonly T[], mine: VehicleSpec): T[] {
  const seen = new Map([[mine, 1]]);
  const round = new Map<T, number>();
  for (const driver of drivers) {
    const car = carFor(driver.id);
    round.set(driver, seen.get(car) ?? 0);
    seen.set(car, (seen.get(car) ?? 0) + 1);
  }
  // Sorting is stable: within a round everybody keeps his place.
  return [...drivers].sort((a, b) => round.get(a)! - round.get(b)!);
}
