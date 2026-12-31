import type { Store } from '../../host/Host';
import { FEATURE_FLAGS } from '../flags';
import { goodSetup, NEUTRAL, type CarSetup } from './setup';

const KEY = 'vetnang.setup.v1';

/** The setup of each car, in a place of its own: a version of the game that knows nothing of it leaves it alone. */
export class SetupStore {
  constructor(private readonly store: Store | null) {}

  of(car: string): CarSetup {
    const stored = this.read()[car];
    return FEATURE_FLAGS.F07_SETUP && stored !== undefined ? goodSetup(stored) : NEUTRAL;
  }

  /** Another tab may have set up another car in the meantime. */
  keep(car: string, setup: CarSetup): void {
    this.kept = { ...this.kept, [car]: setup };
    if (!this.store) return;
    try {
      this.store.setItem(KEY, JSON.stringify(this.read()));
      this.kept = {};
    } catch {
      // Private browsing, or no room: it holds until the page is closed.
    }
  }

  /** What could not be stored. It counts more than what is. */
  private kept: Record<string, unknown> = {};

  private read(): Record<string, unknown> {
    try {
      const all: unknown = JSON.parse(this.store?.getItem(KEY) ?? 'null');
      if (typeof all === 'object' && all !== null && !Array.isArray(all)) return { ...all, ...this.kept };
    } catch {
      // Damaged, or not allowed.
    }
    return this.kept;
  }
}
