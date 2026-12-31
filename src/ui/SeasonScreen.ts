import type { Difficulty, TrackCard } from '../core/types';
import { JOBS, type Job } from '../features/service/Service';
import { say, t } from '../i18n';
import { PLAYER, pointsOf, type SeasonRecord } from '../racing/Championship';
import { button, ChoiceRow, heading, strokes } from './controls';
import { fill, h, named } from './dom';
import { formatDistance, formatInt, titleCase } from './format';
import { paintOf, vehicleOf } from './MainMenu';
import { PointsTable, rivalList } from './PointsTable';
import type { Screen, Shell } from './screen';
import { seasonRoad, type Leg } from './SeasonRoad';
import { difficulties } from './text';

export const seasonResult = (r: SeasonRecord): string => t.season.placed(t.season.place(r.place), t.points(formatInt(r.points)));

const fact = (label: string, ...value: (Node | string)[]): HTMLElement => h('div', 'fact', h('dt', null, label), h('dd', null, ...value));

/** Each sentence on a line of its own. */
const note = (text: string): HTMLElement => h('p', 'season-note', ...(text.match(/[^.]+\./g) ?? [text]).map((line) => h('span', null, line.trim())));

/**
 * The championship between two races: the road of the season along the top, what comes next on the left, the points on the
 * right. Before a season it asks for the difficulty and introduces the rivals.
 */
export class SeasonScreen implements Screen {
  readonly el: HTMLElement;
  private readonly detail = h('p', 'heading-detail');
  private readonly road = h('div', 'season-top');
  private readonly left = h('div', 'season-next');
  private readonly right = h('div', 'season-table');
  private readonly actions = h('div', 'actions');
  private readonly leave: HTMLButtonElement;
  private readonly leaveText = h('span', null);
  private primary: HTMLButtonElement | null = null;
  private table: PointsTable | null = null;
  private asked = false;
  /** Choice for a season that has not begun. */
  private difficulty: Difficulty;

  constructor(private readonly shell: Shell) {
    this.difficulty = shell.selection.difficulty;
    this.leave = button(this.leaveText, () => this.giveUp());
    this.leave.classList.add('quiet');
    this.leave.addEventListener('blur', () => this.ask(false));
    this.el = h('section', { class: 'page page-season', 'aria-label': t.season.title },
      heading(t.season.title, () => shell.back(), this.detail), this.leave, this.road, this.left, this.right, this.actions);
  }

  first(): HTMLElement | null {
    return this.primary;
  }

  opened(): void {
    // The page may lie over another one that changed the car, or be opened again after a race.
    this.shell.actions.setGarage('menu');
    this.show();
  }

  closed(): void {
    this.table?.finish();
    this.ask(false);
  }

  back(): void {
    this.shell.back();
  }

  private show(): void {
    this.table?.finish();
    this.table = null;
    this.ask(false);
    const { championship } = this.shell;
    this.leave.hidden = championship.season === null;
    if (championship.season) this.showSeason();
    else this.showStart();
  }

  // ── Before a season ─────────────────────────────────────────────────────────────────────────────

  private showStart(): void {
    const { championship, catalog, actions } = this.shell;
    this.el.dataset.state = 'start';
    this.detail.textContent = t.season.fresh;
    fill(this.road, seasonRoad(championship.route.map((track): Leg => ({ track, state: 'coming' }))));
    const best = h('p', 'season-best');
    const showBest = (): void => {
      const record = championship.best(this.difficulty);
      best.textContent = record ? t.season.best(seasonResult(record)) : '';
    };
    showBest();
    const level = new ChoiceRow({
      label: t.setup.difficulty, value: this.difficulty, options: difficulties(),
      change: (value) => {
        this.difficulty = value;
        showBest();
      },
    });
    const missing = catalog.tracks.filter((track) => championship.missing.includes(track.id)).map((track) => titleCase(track.name));
    fill(this.left,
      h('p', 'season-about', t.season.about(championship.route.length)),
      h('div', 'rows', level.el, h('div', 'row', h('span', 'row-label', t.season.yourCar), named('p', 'season-car', this.carName()))),
      best,
      // Who has a season waiting knows the rules, but must know that this button ends it.
      missing.length > 0
        ? note(t.season.waits(missing.join(', ')))
        : h('ul', 'season-rules', ...t.season.rules.map((rule) => h('li', null, rule))));
    fill(this.right, h('h3', 'points-title', t.season.rivals), rivalList(catalog.vehicles, (driver) => championship.carOf(driver)));
    this.primary = button(t.season.start, () => {
      championship.begin(this.difficulty);
      actions.startSeasonRace();
    }, { kind: 'primary', sound: 'start' });
    fill(this.actions, this.primary, this.changeCar());
  }

  // ── During a season ─────────────────────────────────────────────────────────────────────────────

  private showSeason(): void {
    const { championship, actions } = this.shell;
    const season = championship.season!;
    const { races, route } = season;
    const { next, latest, fresh } = championship;
    this.el.dataset.state = next ? 'race' : 'over';
    this.detail.replaceChildren(
      h('span', null, next ? t.season.round(races.length + 1, route.length) : t.season.races(races.length)), h('span', null, t.difficulty[season.difficulty]));

    const legs = route.map((id, i): Leg => {
      const track = this.track(id);
      const race = races[i];
      if (!race) return { track, state: i === races.length ? 'next' : 'coming' };
      const place = race.order.indexOf(PLAYER) + 1;
      return { track, state: 'done', place: t.season.place(place), gain: `+${pointsOf(race).get(PLAYER) ?? 0}`, won: place === 1 };
    });
    fill(this.road, seasonRoad(legs, fresh));

    fill(this.left,
      ...(next
        ? [
            h('div', 'track-head', named('h3', null, titleCase(next.name)), h('p', 'track-subtitle', say(next.subtitle))),
            h('dl', 'facts',
              fact(t.tracks.length, formatDistance(next.length)),
              fact(t.tracks.difficulty, t.tracks.levels[next.difficulty], strokes(next.difficulty)),
              fact(t.setup.weather, t.weathers[next.weather] ?? ''),
              fact(t.season.yourCar, named('span', null, this.carName()))),
          ]
        : [h('div', 'track-head', h('h3', null, t.season.over), h('p', 'track-subtitle', t.season.overText))]),
      this.crew(),
      latest && note(next ? t.season.mayRepeat : t.season.mayRepeatLast));

    const after = championship.table();
    this.table = new PointsTable(after, paintOf(this.shell).hex, races.length ? championship.table(races.length - 1) : null);
    fill(this.right, h('h3', 'points-title', t.season.after(races.length, route.length)), this.table.el);
    if (fresh) {
      championship.fresh = false;
      this.table.play();
    }

    this.primary = next
      ? button(latest ? t.season.next : t.setup.start, () => actions.startSeasonRace(true), { kind: 'primary', sound: 'start' })
      : button(t.season.ceremony, () => {
          if (championship.finish()) this.shell.open('podium');
        }, { kind: 'primary', sound: 'start' });
    fill(this.actions, this.primary, latest && button(t.season.repeat(titleCase(this.track(latest.trackId).name)), () => actions.startSeasonRace(), { sound: 'start' }), next && this.changeCar());
  }

  /** What the crew leaves out before the next race. */
  private crew(): HTMLElement | null {
    const { championship } = this.shell;
    const { crew } = championship;
    if (!crew) return null;
    const { wear, damage } = crew.car;
    const percent: Record<Job, number> = { tyres: Math.round(wear * 100), body: Math.round(damage * 100), boost: 0 };
    // The last choice would reach the points table on the smallest phones.
    const tight = window.matchMedia('(max-height: 656px) and (max-width: 660px)').matches ? 1 : 0;
    const row = new ChoiceRow({
      label: t.season.crew, value: crew.skip, options: JOBS.map((value) => ({ value, label: t.season.jobs[value](percent[value])[tight] })),
      note: t.season.crewNote, change: (job) => championship.leaveOut(job),
    });
    return h('div', 'rows season-crew', row.el);
  }

  private changeCar(): HTMLButtonElement {
    return button(t.season.changeCar, () => this.shell.open('vehicles'));
  }

  private track(id: string): TrackCard {
    return this.shell.catalog.tracks.find((x) => x.id === id)!;
  }

  private carName(): string {
    return titleCase(vehicleOf(this.shell).name);
  }

  /** A whole season is lost, so the same button asks once more. */
  private giveUp(): void {
    if (!this.asked) {
      this.ask(true);
      return;
    }
    this.shell.championship.giveUp();
    this.show();
    this.primary?.focus({ preventScroll: true });
  }

  private ask(on: boolean): void {
    this.asked = on;
    this.leaveText.textContent = on ? t.season.giveUpAsk : t.season.giveUp;
    this.leave.dataset.asked = on ? '1' : '';
  }
}
