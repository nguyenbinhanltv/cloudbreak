import { t } from '../i18n';
import { snowOf } from '../racing/duel';
import { dayOf } from '../racing/SnowHunt';
import { kindOfDay } from '../racing/snowKinds';
import { button } from './controls';
import { fill, h, svg } from './dom';
import { RIVAL } from './findIcons';
import { formatInt } from './format';
import type { Screen, Shell } from './screen';
import { dayName } from './today';

/** What a link from a friend opens: their points, and one button to the same snow. */
export class DuelScreen implements Screen {
  readonly el = h('section', { class: 'page page-duel' });
  private readonly text = h('div', 'duel-text');
  private readonly actions = h('div', 'actions');

  constructor(private readonly shell: Shell) {
    this.el.setAttribute('aria-label', t.snow.duel.title);
    this.el.append(this.text, this.actions);
  }

  first(): HTMLElement | null {
    return this.actions.querySelector('button');
  }

  opened(): void {
    const { shell } = this;
    const { points, marks, snow } = shell.duel!;
    const text = t.snow.duel;
    const today = dayOf(new Date());
    const race = snow && snowOf(snow, today);
    const kind = race && ('daily' in race ? kindOfDay(today) : race.kind);
    fill(this.text,
      h('p', 'duel-title', svg(RIVAL), text.title),
      h('p', 'hero hero-score', formatInt(points), h('small', null, t.pointsUnit)),
      h('p', 'result-facts', h('span', null, t.modes.snow.name), kind && h('span', null, t.snow.kinds[kind].name), race && 'daily' in race && h('span', null, dayName(today))),
      h('p', 'duel-about', race ? text.about : text.gone),
      race && h('p', 'duel-note', text.unchecked));
    fill(this.actions,
      button(race ? text.take : text.today, () => shell.actions.startRace({
        ...shell.selection, mode: 'snow', opponents: 0, ...(race ? { ...race, duel: { points, marks } } : { daily: today }),
      }), { kind: 'primary', sound: 'start' }),
      button(t.results.menu, () => shell.back(), { sound: 'back' }));
  }

  back(): void {
    this.shell.back();
  }
}
