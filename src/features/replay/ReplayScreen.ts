import { t } from '../../i18n';
import { button, optionButton, RadioGroup, SliderRow } from '../../ui/controls';
import { h } from '../../ui/dom';
import { formatDecimal, formatTime } from '../../ui/format';
import type { Screen, Shell } from '../../ui/screen';
import type { ReplayControls } from './Replay';
import { VIEWS } from './views';
import './replay.css';

const RATES = [1, 0.5, 0.25] as const;
/** The clock on the bar goes on in steps of this many seconds. */
const TICK = 0.1;
/** Milliseconds without a hand on anything after which the bar leaves the picture to the race. */
const IDLE = 3500;

/** The race once more: only a bar along the bottom, with the clock, the cameras and the pace. */
export class ReplayScreen implements Screen {
  readonly el: HTMLElement;
  private replay: ReplayControls | null = null;
  private readonly play: HTMLButtonElement;
  private readonly clock: SliderRow;
  private readonly views: RadioGroup;
  private readonly rates: RadioGroup;
  private readonly slowest: HTMLButtonElement;
  private shown = NaN;
  private timer = 0;
  /** Something was touched: the bar is there, and stays while the race stands. */
  private readonly wake = (): void => {
    clearTimeout(this.timer);
    this.el.dataset.idle = '';
    if (this.replay?.playing) this.timer = window.setTimeout(() => (this.el.dataset.idle = '1'), IDLE);
  };

  constructor(private readonly shell: Shell) {
    const text = t.replay;
    this.play = button('', () => this.replay?.toggle(), { kind: 'primary' });
    this.clock = new SliderRow({
      label: text.time, min: 0, max: 1, step: 1, value: 0, format: (value) => formatTime(value, 0), change: (value) => this.replay?.seek(value),
    });
    const views = VIEWS.map((view) => optionButton(text.views[view]));
    const viewList = h('div', { class: 'options', 'aria-label': text.camera }, ...views);
    this.views = new RadioGroup(viewList, views, 0, (i) => this.replay && (this.replay.view = VIEWS[i]));
    const rates = RATES.map((rate) => optionButton(`${rate === 1 ? '1' : formatDecimal(rate, rate === 0.5 ? 1 : 2)}×`));
    this.slowest = rates[rates.length - 1];
    const rateList = h('div', { class: 'options replay-rates', 'aria-label': text.speed }, ...rates);
    this.rates = new RadioGroup(rateList, rates, 0, (i) => this.replay && (this.replay.rate = RATES[i]));
    this.el = h('section', { class: 'page page-replay', 'aria-label': text.name },
      h('div', 'replay-bar', this.clock.el, h('div', 'replay-row', this.play, viewList, rateList, button(text.leave, () => this.back(), { sound: 'back' }))));
    for (const kind of ['focusin', 'click', 'input']) this.el.addEventListener(kind, this.wake);
  }

  first(): HTMLElement | null {
    return this.play;
  }

  opened(): void {
    const { shell } = this;
    const replay = (this.replay = shell.actions.openReplay());
    if (!replay) return;
    this.clock.setRange(Math.floor(replay.from), Math.ceil(replay.to));
    this.views.set(VIEWS.indexOf(replay.view));
    this.rates.set(0);
    // The smallest phones have no room for it.
    this.slowest.hidden = window.innerWidth < 640;
    this.shown = NaN;
    replay.onMove = () => this.write();
    this.write();
    window.addEventListener('pointermove', this.wake);
    window.addEventListener('pointerdown', this.wake);
    this.wake();
  }

  closed(): void {
    if (this.replay) this.replay.onMove = null;
    this.replay = null;
    window.removeEventListener('pointermove', this.wake);
    window.removeEventListener('pointerdown', this.wake);
    this.wake();
    this.shell.actions.closeReplay();
  }

  covered(): void {
    if (this.replay?.playing) this.replay.toggle();
  }

  back(): void {
    this.shell.back();
  }

  /** Q and E, or the shoulder buttons: another camera. */
  tab(step: 1 | -1): void {
    const { replay } = this;
    if (!replay) return;
    const i = (VIEWS.indexOf(replay.view) + step + VIEWS.length) % VIEWS.length;
    replay.view = VIEWS[i];
    this.views.set(i);
    this.wake();
  }

  /** The start button and P. */
  start(): void {
    this.replay?.toggle();
    this.wake();
  }

  private write(): void {
    const { time, playing } = this.replay!;
    const label = playing ? t.replay.pause : t.replay.play;
    if (this.play.textContent !== label) {
      this.play.textContent = label;
      // It has come to its end: the buttons are wanted again.
      if (!playing) this.wake();
    }
    if (Math.abs(time - this.shown) < TICK) return;
    this.shown = time;
    this.clock.set(time);
  }
}
