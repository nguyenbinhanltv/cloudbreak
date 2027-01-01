import type { Host } from '../host/Host';
import type { GameEventMap, GameEventName } from './types';

/** The way of a newcomer, in this order and under these numbers: the statistics of the place count who gets how far. */
const STEPS = ['menu', 'race_pressed', 'driving', 'first_heap', 'avalanche', 'finish', 'second_run'] as const;
type Step = (typeof STEPS)[number];

/** After this many runs to the end, and with a medal, somebody knows whether they like it. */
const LIKE_AFTER = 2;

/** Tells the place where the game runs how far somebody gets on the snow on this visit, every step once. */
export class FirstRun {
  private readonly reached = new Set<Step>();
  private finished = 0;
  private asked = false;

  constructor(private readonly host: Pick<Host, 'step' | 'note' | 'like'>) {}

  reach(step: Step): void {
    if (this.reached.has(step)) return;
    this.reached.add(step);
    this.host.step(STEPS.indexOf(step) + 1, step);
  }

  onEvent<K extends GameEventName>(name: K, payload: GameEventMap[K]): void {
    if (name === 'countdown' && (payload as GameEventMap['countdown']).value === 0) this.reach(this.finished ? 'second_run' : 'driving');
    else if (name === 'snow:pile') this.reach('first_heap');
    else if (name === 'snow:avalanche') this.reach('avalanche');
  }

  /** `newcomer`: nobody has driven to the end here before. True when this is the moment to ask for a like. */
  finish(newcomer: boolean, medal: boolean): boolean {
    this.reach('finish');
    if (newcomer && !this.finished) this.host.note('tutorial_complete');
    this.finished++;
    return this.host.like !== null && !this.asked && medal && this.finished >= LIKE_AFTER;
  }

  /** Once on a visit, whatever the answer. */
  askForLike(): void {
    if (this.asked) return;
    this.asked = true;
    this.host.like?.();
  }
}
