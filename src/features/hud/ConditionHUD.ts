import type { CarCondition } from '../../core/types';
import { h, svg } from '../../ui/dom';
import './condition.css';

const STEPS = ['0', '1', '2', '3'] as const;
/** Heat at which a tyre turns yellow and red, and damage at which the body does. */
const WARM = 0.5;
const HOT = 0.7;
const BENT = 0.1;
const BROKEN = 0.4;
/** Wear that is worth showing. */
const WORN = 0.35;
/** A value has to fall this far below its mark again before the colour goes, so that nothing flickers. */
const SLACK = 0.06;
/** Seconds that the car stays on the screen once everything is fine again. */
const LINGER = 1.5;

/** Which of two marks a value has passed, given the answer of last time. */
export function stepOf(value: number, first: number, second: number, before: number): 0 | 1 | 2 {
  if (value >= second - (before === 2 ? SLACK : 0)) return 2;
  return value >= first - (before >= 1 ? SLACK : 0) ? 1 : 0;
}

/**
 * The car from above, with its tyres. It only comes up when there is something to see: hot or worn tyres, a bent body. And
 * three small arrows over the boost meter that fill up in the wake of another car.
 */
export class ConditionHUD {
  readonly car: HTMLElement;
  readonly tow = h('span', 'tow', h('i'), h('i'), h('i'));
  private readonly tyres: SVGElement[];
  private readonly body: SVGElement;
  private readonly shown = [-1, -1, -1, -1];
  private bent = -1;
  private worn = false;
  private depth = -1;
  private on = false;
  private left = 0;

  constructor() {
    const picture = svg(`<svg viewBox="0 0 40 68" aria-hidden="true">
      <path class="condition-body" d="M13 5.500Q20 2 27 5.500L30 15V33L31 42V59Q20 65 9 59V42L10 33V15Z"/>
      <path class="condition-glass" d="M13 24Q20 20.500 27 24L25.500 31H14.500ZM14.500 45H25.500L26.500 51Q20 53.500 13.500 51Z"/>
      ${[[3, 11], [31, 11], [2, 43], [31, 43]].map(([x, y]) => `<rect class="condition-tyre" x="${x}" y="${y}" width="7" height="15"/>`).join('')}
    </svg>`);
    this.tyres = [...picture.querySelectorAll<SVGElement>('.condition-tyre')];
    this.body = picture.querySelector<SVGElement>('.condition-body')!;
    this.car = h('div', 'condition', picture);
    this.restart();
  }

  restart(): void {
    this.shown.fill(-1);
    this.bent = this.depth = -1;
    this.left = 0;
    this.write(null);
    this.show(false);
  }

  update(condition: CarCondition | null, dt: number): void {
    if (!condition) return;
    this.left = Math.max(0, this.left - dt);
    if (this.write(condition)) this.left = LINGER;
    this.show(this.left > 0);
  }

  /** Writes only what has changed. True when there is something to see. */
  private write(c: CarCondition | null): boolean {
    const { shown } = this;
    let seen = false;
    for (let i = 0; i < 4; i++) {
      const step = c ? stepOf(c.heat[i], WARM, HOT, shown[i]) : 0;
      if (step !== shown[i]) this.tyres[i].dataset.step = STEPS[(shown[i] = step)];
      seen ||= step > 0;
    }
    const bent = c ? stepOf(c.damage, BENT, BROKEN, this.bent) : 0;
    if (bent !== this.bent) this.body.dataset.step = STEPS[(this.bent = bent)];
    const worn = c !== null && c.wear > WORN;
    if (worn !== this.worn) {
      this.worn = worn;
      this.car.dataset.worn = worn ? '1' : '';
    }
    const tow = c ? c.tow : 0;
    const depth = tow > 0.75 ? 3 : tow > 0.4 ? 2 : tow > 0.12 ? 1 : 0;
    if (depth !== this.depth) this.tow.dataset.depth = STEPS[(this.depth = depth)];
    return seen || bent > 0 || worn;
  }

  private show(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    this.car.dataset.on = on ? '1' : '';
  }
}
