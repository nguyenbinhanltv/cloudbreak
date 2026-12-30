import type { RaceConfig, TrackCard } from '../core/types';
import { say, t } from '../i18n';
import { h, named, type Child } from './dom';
import { formatDistance, formatTime, titleCase } from './format';
import { play } from './motion';
import { MODES } from './text';

/** Full-screen moments between the menus and the driving: the introduction, the countdown and the finish line. */
export class Overlays {
  readonly el = h('div', 'overlays');
  private readonly count = h('div', { class: 'count', 'aria-live': 'assertive' });
  private lower: HTMLElement | null = null;

  constructor() {
    this.el.append(this.count);
  }

  private showLower(kind: string, ...children: Child[]): void {
    this.lower?.remove();
    this.lower = h('div', `lower ${kind}`, ...children);
    this.el.append(this.lower);
  }

  intro(track: TrackCard, config: RaceConfig): void {
    this.clear();
    const { season } = config;
    const facts = [t.modes[config.mode].name];
    if (!MODES[config.mode].solo) facts.push(season ? t.season.round(season.round, season.rounds) : t.opponents(config.opponents), t.difficulty[config.difficulty]);
    facts.push(t.weathers[config.weatherId] ?? '');
    this.showLower('lower-intro',
      h('p', { class: 'lower-region', lang: 'vi' }, track.region, h('span', null, formatDistance(track.length))),
      named('h1', null, titleCase(track.name)),
      h('i', 'ray'),
      h('p', 'lower-subtitle', say(track.subtitle)),
      h('p', 'lower-facts', ...facts.map((fact) => h('span', null, fact))),
    );
    // The game itself listens for the key, the button and the tap; this only says so.
    this.el.append(h('p', 'skip', h('kbd', 'only-keys', 'Enter'), h('kbd', 'only-pad', 'A'), h('span', 'only-touch', t.intro.skipTouch), h('span', 'not-touch', t.intro.skip)));
  }

  /** The number rises over a horizon that widens with every beat. */
  countdown(value: 3 | 2 | 1 | 0): void {
    this.leaveLower();
    const go = value === 0;
    this.count.dataset.beat = String(value);
    this.count.replaceChildren(h('div', 'count-sky', h('span', null, go ? t.race.go : String(value))), h('i', 'count-horizon'));
    const [sky, horizon] = [...this.count.children] as HTMLElement[];
    play(sky.firstElementChild!, [{ transform: 'translateY(72%)', opacity: 0 }, { transform: 'none', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }], 420);
    const width = [1, 0.62, 0.4, 0.22][value];
    const before = [0.62, 0.4, 0.22, 0][value];
    horizon.style.transform = `scaleX(${width})`;
    play(horizon, [{ transform: `scaleX(${before})` }, { transform: `scaleX(${width})` }], 420);
    if (go) play(this.count, [{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], 1100).finished.then(() => this.count.replaceChildren(), () => undefined);
    else for (const a of this.count.getAnimations()) a.cancel();
  }

  finish(position: number, racers: number, time: number, solo: boolean): void {
    this.leaveLower();
    this.showLower('lower-finish',
      h('h1', null, t.race.finished),
      h('i', 'ray'),
      h('p', 'lower-result', !solo && racers > 1 && h('span', null, t.race.place(position, racers)), h('span', null, formatTime(time))),
    );
  }

  private leaveLower(): void {
    this.el.querySelector('.skip')?.remove();
    const old = this.lower;
    if (!old) return;
    this.lower = null;
    play(old, [{ opacity: 1 }, { opacity: 0 }], 260).finished.then(() => old.remove(), () => old.remove());
  }

  clear(): void {
    this.el.querySelector('.skip')?.remove();
    this.lower?.remove();
    this.lower = null;
    this.count.replaceChildren();
  }
}
