import type { GameEventMap, GameEventName, VehicleTelemetry } from '../../core/types';
import { numberMarks, t } from '../../i18n';
import { Digits } from '../../ui/digits';
import { h } from '../../ui/dom';
import { formatDelta, formatTime } from '../../ui/format';
import { reveal, shift, StyleSlot } from '../../ui/steps';
import { Sectors, type Sector } from './Sectors';
import './telemetry.css';

/** What the driver does and what the car makes of it. `hands`: the wheel, -1 left .. 1 right. */
export interface Dash {
  car: VehicleTelemetry;
  hands: number;
}

const G = 9.81;
/** Rim of the circle, in g: about what the best tyres hold with all the air pressing on them. */
const RIM = 2.5;
/** Seconds between two readings of the number: it could not be read any faster. */
const READ = 0.1;
/** No road has more stretches than this. */
const MOST = 10;
/** Moves down by 0..1 of the own height. */
const LOWER = Array.from({ length: 201 }, (_, i) => `translateY(${i / 2}%)`);

/** 0 one side of the circle .. 1 the other one, for an acceleration in m/s². */
export const across = (acceleration: number): number => Math.min(1, Math.max(0, 0.5 + acceleration / G / RIM / 2));

/**
 * Pedals, wheel, revs and forces in the lower left corner, and what each stretch of the road has cost or gained. Off until the
 * player wants it. Everything that moves is a transform from a table.
 */
export class TelemetryPanel {
  readonly el: HTMLElement;
  private readonly bars: { throttle: StyleSlot; brake: StyleSlot; revs: StyleSlot; wheel: StyleSlot; side: StyleSlot; ahead: StyleSlot };
  private readonly names = { throttle: document.createTextNode(''), brake: document.createTextNode(''), wheel: document.createTextNode('') };
  private readonly force = new Digits('0.0', 2);
  private readonly marks: HTMLElement[];
  private readonly last = document.createTextNode('');
  private readonly lastEl: HTMLElement;
  private readonly sectors = new Sectors();
  /** What the last stretch was, for writing it again in another language. */
  private shown: { number: number; sector: Sector } | null = null;
  private passed = 0;
  private wanted = false;
  private read = 0;

  constructor() {
    const bar = (kind: string, name: Text): [HTMLElement, HTMLElement] => {
      const fill = h('i');
      return [h('div', `telemetry-row telemetry-${kind}`, h('span', null, name), h('span', 'telemetry-bed', fill)), fill];
    };
    const [throttle, throttleFill] = bar('throttle', this.names.throttle);
    const [brake, brakeFill] = bar('brake', this.names.brake);
    const [wheel, wheelMark] = bar('wheel', this.names.wheel);
    const revs = h('i');
    const ahead = h('i', 'telemetry-ball');
    const side = h('i', 'telemetry-side', ahead);
    this.bars = {
      throttle: new StyleSlot(throttleFill.style), brake: new StyleSlot(brakeFill.style), revs: new StyleSlot(revs.style), wheel: new StyleSlot(wheelMark.style),
      side: new StyleSlot(side.style), ahead: new StyleSlot(ahead.style),
    };
    this.marks = Array.from({ length: MOST }, () => h('i', { hidden: true }));
    this.lastEl = h('span', null, this.last);
    this.el = h('div', 'telemetry',
      h('div', 'telemetry-revs', revs),
      h('div', 'telemetry-rows', throttle, brake, wheel),
      h('div', 'telemetry-g', h('span', 'telemetry-circle', side), h('span', null, this.force.el, ' G')),
      h('div', 'telemetry-sectors', ...this.marks, this.lastEl),
    );
    this.relabel();
  }

  relabel(): void {
    const { names } = this;
    names.throttle.data = t.telemetry.throttle;
    names.brake.data = t.telemetry.brake;
    names.wheel.data = t.telemetry.wheel;
    this.force.setSign(numberMarks().decimal);
    if (this.shown) this.write();
  }

  setWanted(on: boolean): void {
    if (on === this.wanted) return;
    this.wanted = on;
    this.el.dataset.on = on ? '1' : '';
  }

  restart(): void {
    this.sectors.restart();
    this.passed = this.read = 0;
    this.shown = null;
    this.last.data = '';
    for (const mark of this.marks) {
      mark.hidden = true;
      mark.dataset.trend = '';
    }
  }

  update({ car, hands }: Dash, dt: number): void {
    if (!this.wanted) return;
    const { bars } = this;
    bars.throttle.transform(reveal(car.throttle));
    bars.brake.transform(reveal(car.brake));
    bars.revs.transform(reveal(car.rpm));
    bars.wheel.transform(shift((hands + 1) / 2));
    // The ball is a loose thing in the car: it rolls to the front under the brakes and to the outside of a bend.
    bars.side.transform(shift(across(-car.latAccel)));
    bars.ahead.transform(LOWER[Math.round(across(car.longAccel) * 200)]);
    if ((this.read -= dt) > 0) return;
    this.read = READ;
    this.force.set(Math.min(99, Math.round((Math.hypot(car.latAccel, car.longAccel) / G) * 10)));
  }

  onEvent<K extends GameEventName>(name: K, payload: GameEventMap[K], best: number | null): void {
    if (name === 'checkpoint') {
      const e = payload as GameEventMap['checkpoint'];
      this.pass(e, e.total + 1);
    } else if (name === 'finish' && this.passed > 0) {
      const { time } = payload as GameEventMap['finish'];
      this.pass({ time, delta: best === null ? null : time - best }, this.passed + 1);
    }
  }

  private pass(e: Pick<GameEventMap['checkpoint'], 'time' | 'delta'>, of: number): void {
    const sector = this.sectors.pass(e);
    this.shown = { number: ++this.passed, sector };
    this.marks.forEach((mark, i) => (mark.hidden = i >= of));
    const trend = sector.delta === null ? 'even' : sector.delta <= 0 ? 'gain' : 'loss';
    const mark = this.marks[this.passed - 1];
    if (mark) mark.dataset.trend = trend;
    this.lastEl.dataset.trend = trend;
    this.write();
  }

  private write(): void {
    const { number, sector } = this.shown!;
    this.last.data = `${t.telemetry.sector(number)}  ${sector.delta === null ? formatTime(sector.time, 2) : formatDelta(sector.delta)}`;
  }
}
