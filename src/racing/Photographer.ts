import type { GameEventMap, GameEventName, HuntResults, Postcard } from '../core/types';
import type { RoadPath } from '../world/RoadPath';
import { SAOLA, type SnowHunt } from './SnowHunt';

/** Where the camera stands and looks, in metres from the middle of the car: to the right, up, ahead. `fov` in degrees. */
export interface View {
  at: readonly [number, number, number];
  look: readonly [number, number, number];
  fov: number;
}

type Subject = 'saola' | 'dragon' | 'avalanche' | 'treasure';

/** Seconds after a treasure was hit: the lid is off and the snow still in the air. */
const BURST = 0.12;
/** Metres between car and avalanche for the first picture, and for better ones. */
const NEAR = [40, 24, 15] as const;
/** Share of the dragon that has come over the road when its picture is taken. */
const OVER = 0.34;
/** Metres before the saola. */
const BESIDE = 13;

/**
 * Picks the moments of a run in the snow that are worth a picture, and the place to take it from. At most one of each
 * kind, and another one of the avalanche when it comes much nearer: each costs the time of one more view.
 */
export class Photographer {
  private readonly pictures = new Map<Subject, HTMLCanvasElement>();
  /** Seconds until the treasure is in the air. */
  private burst = Infinity;
  private treasure = false;
  private near = 0;
  private met = false;
  private flew = false;

  constructor(
    private readonly hunt: SnowHunt,
    private readonly path: RoadPath,
  ) {}

  onEvent<K extends GameEventName>(name: K, payload: GameEventMap[K]): void {
    if (name !== 'snow:pile' || (payload as GameEventMap['snow:pile']).kind !== 'gold' || this.treasure) return;
    this.treasure = true;
    this.burst = BURST;
  }

  /** What to take a picture of now. `s`: where the car is. */
  due(dt: number, s: number): Subject | null {
    const { gap } = this.hunt.snapshot;
    this.burst -= dt;
    if (this.burst <= 0) {
      this.burst = Infinity;
      return 'treasure';
    }
    // Its head is over the road, and the car not yet below it.
    if (!this.flew && (this.hunt.dragon.gate ?? 0) > OVER) {
      this.flew = true;
      return 'dragon';
    }
    if (gap !== null && this.near < NEAR.length && gap < NEAR[this.near]) {
      while (this.near < NEAR.length && gap < NEAR[this.near]) this.near++;
      return 'avalanche';
    }
    if (this.hunt.saola === 'met' && !this.met && s > SAOLA.meets - BESIDE) {
      this.met = true;
      return 'saola';
    }
    return null;
  }

  /** The place for it. The car is at `s`, `d` metres to the right of the middle. */
  view(subject: Subject, s: number, d: number): View {
    // From behind, with the animal before the sky.
    if (subject === 'saola') return { at: [-2.5, 1.3, -6.2], look: [-0.7, 1.1, 12], fov: 54 };
    // From low behind the car, with the whole of it in the air.
    if (subject === 'dragon') return { at: [-1.5, 0.95, -6.6], look: [1.2, 4.1, 14], fov: 62 };
    // From the front, on the side where there is more road, unless a heap stands there.
    const far = subject === 'avalanche' ? 9 : 7.5;
    const wide = subject === 'avalanche' ? 2.7 : 2.4;
    const [right, left] = [this.path.lookup(this.path.halfRight, s + far), this.path.lookup(this.path.halfLeft, s + far)];
    const free = (side: number): boolean =>
      d + side < right - 0.6 && d + side > -left + 0.6 && !this.hunt.piles.some((p) => p.burst < 0 && Math.abs(p.s - s - far) < 3 && Math.abs(p.d - d - side) < 2.4);
    const sides = d < 0 ? [wide, -wide] : [-wide, wide];
    const side = sides.find(free);
    return subject === 'avalanche'
      ? { at: [side ?? sides[0], side === undefined ? 3.2 : 1.7, far], look: [0, 1, 0], fov: 48 }
      : { at: [side ?? sides[0], side === undefined ? 3 : 1.2, far], look: [0, 0.7, 0], fov: 46 };
  }

  keep(subject: Subject, picture: HTMLCanvasElement): void {
    this.pictures.set(subject, picture);
  }

  /** The best of the run: to meet the saola is rarer than the dragon, which nobody believes without a picture; then to get away, and that is more than a treasure. */
  best({ saola, avalanche, gate }: Pick<HuntResults, 'saola' | 'avalanche' | 'gate'>): Postcard | null {
    const { pictures } = this;
    const list: [Postcard['moment'], HTMLCanvasElement | undefined | false][] = [
      ['saola', saola && pictures.get('saola')],
      ['dragon', gate && pictures.get('dragon')],
      ['escaped', avalanche === 'escaped' && pictures.get('avalanche')],
      ['treasure', pictures.get('treasure')],
      ['buried', pictures.get('avalanche')],
    ];
    const found = list.find(([, picture]) => picture);
    return found ? { moment: found[0], picture: found[1] as HTMLCanvasElement } : null;
  }
}
