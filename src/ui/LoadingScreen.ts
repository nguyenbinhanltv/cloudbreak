import type { RaceConfig, TrackCard } from '../core/types';
import { say, t } from '../i18n';
import { h, named, svg } from './dom';
import { formatDistance, titleCase } from './format';
import { ICONS } from './icons';
import { trackOutline } from './outline';
import type { DriftLesson } from './DriftLesson';
import type { Screen } from './screen';
import { Still } from './Still';
import { drivingTip, MODES } from './text';
import type { UIActions } from './UIManager';
import { wordmark } from './wordmark';

/** The road itself is the progress bar: daylight runs along it from the start line to the finish. */
export class LoadingScreen implements Screen {
  readonly el = h('section', 'loading');
  private readonly still = new Still();
  private readonly head = h('div', 'loading-head');
  private readonly road = h('div', 'loading-road');
  private readonly tip = h('p', 'loading-tip');
  private readonly label = h('span', 'loading-label');
  private readonly percent = h('b', null, '0');
  private readonly bar = h('div', { class: 'loading-foot', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100 },
    this.tip, h('p', 'loading-state', this.label, this.percent, '%'));
  private turns = 0;

  constructor(private readonly actions: Pick<UIActions, 'quitToMenu' | 'uiSound'>, private readonly drift: Pick<DriftLesson, 'open'>) {}

  get open(): boolean {
    return this.el.dataset.open === '1';
  }

  /** Nothing to choose here: who still taps Enter must not leave by accident. */
  first(): null {
    return null;
  }

  back(): void {
    this.actions.uiSound('back');
    this.actions.quitToMenu();
  }

  show(track: TrackCard, config?: RaceConfig): void {
    const season = config?.season;
    const snow = config?.mode === 'snow';
    this.el.setAttribute('aria-label', t.loading.track);
    this.bar.setAttribute('aria-label', t.loading.progress);
    const leave = h('button', { type: 'button', class: 'heading-back', 'aria-label': t.common.back, 'data-sound': 'back', click: () => this.actions.quitToMenu() }, svg(ICONS.back));
    this.still.clear();
    this.still.show(track.id, config?.weatherId);
    this.el.replaceChildren(this.still.el, h('div', 'loading-top', leave, wordmark()), this.head, this.road, this.bar);
    this.head.replaceChildren(
      named('h2', null, titleCase(track.name)),
      h('p', null, h('span', null, say(track.subtitle)), h('span', null, formatDistance(track.length)), season && h('span', null, t.season.round(season.round, season.rounds)), snow && h('span', null, config.kind ? t.snow.kinds[config.kind].name : t.modes.snow.name)));
    this.road.replaceChildren(trackOutline(track, 'progress') ?? h('div', 'loading-line'));
    this.tip.textContent = snow && config.kind && config.kind !== 'first' ? t.snow.kinds[config.kind].about : snow ? t.snow.tips[this.turns++ % t.snow.tips.length] : drivingTip(track.tips, this.turns++, this.drift.open, config !== undefined && !MODES[config.mode].solo);
    this.set(0, t.loading.prepare);
    this.el.dataset.open = '1';
  }

  set(fraction: number, label: string): void {
    const f = Math.max(0, Math.min(1, fraction));
    const text = String(Math.round(f * 100));
    this.el.style.setProperty('--f', f.toFixed(3));
    this.label.textContent = label;
    this.percent.textContent = text;
    this.bar.setAttribute('aria-valuenow', text);
  }

  hide(): void {
    this.el.dataset.open = '';
  }

  /** Forgets the texts of the last loading: show() writes all of them again, in the language of that moment. */
  clear(): void {
    this.el.removeAttribute('aria-label');
    this.el.replaceChildren();
  }
}
