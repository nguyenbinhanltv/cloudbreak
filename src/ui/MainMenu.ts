import { SNOW_PLACE } from '../config/GameConfig';
import { say, t } from '../i18n';
import { fill, h, named, svg } from './dom';
import { PENNANT } from './findIcons';
import { formatDistance, formatInt, formatTime, titleCase } from './format';
import { heading, languageSwitch } from './controls';
import type { Screen, Shell } from './screen';
import { PLAYER } from '../racing/Championship';
import { dayOf } from '../racing/SnowHunt';
import { kindOfDay, weatherOfKind } from '../racing/snowKinds';
import { stillOf } from './Still';
import { streakText, taskMarks } from './TaskList';
import { challenges, MODES } from './text';
import { wordmark } from './wordmark';
import type { GameMode } from '../core/types';
import { dayName } from './today';

export const trackOf = (shell: Shell, id = shell.selection.trackId) => shell.catalog.tracks.find((t) => t.id === id) ?? shell.catalog.tracks[0];
export const vehicleOf = (shell: Shell) => shell.catalog.vehicles.find((v) => v.id === shell.selection.vehicleId) ?? shell.catalog.vehicles[0];
export const paintOf = (shell: Shell) => shell.catalog.paints.find((p) => p.id === shell.selection.paintId) ?? shell.catalog.paints[0];

/** What "Race now" starts, in one line. */
function raceSummary(shell: Shell): string {
  const { selection } = shell;
  const parts = [titleCase(trackOf(shell, selection.mode === 'snow' ? SNOW_PLACE.trackId : undefined).name), t.modes[selection.mode].name];
  if (!MODES[selection.mode].solo) parts.push(t.opponents(selection.opponents), t.difficulty[selection.difficulty]);
  return parts.join(', ');
}

/** The season under way in one line: "Championship, race 3 of 6, Vĩnh Hy". */
function seasonSummary(shell: Shell): string {
  const { season, next } = shell.championship;
  if (!season) return '';
  return [t.season.title, seasonProgress(shell).toLocaleLowerCase(), ...(next ? [titleCase(next.name)] : [])].join(', ');
}

function seasonProgress({ championship }: Shell): string {
  const season = championship.season!;
  return championship.next ? t.season.round(season.races.length + 1, season.route.length) : t.season.over;
}

interface Item {
  label: string;
  about(): string;
  go(): void;
  start?: boolean;
}

/** A vertical list whose focused line is underlined by light coming in from the left edge of the screen. */
function menuList(items: readonly Item[], describe: (text: string) => void): HTMLElement {
  return h('nav', { class: 'menu', 'aria-label': t.menu.label },
    ...items.map((item) => h('button', {
      type: 'button', class: 'menu-item', 'data-hover': true, 'data-sound': item.start ? 'start' : 'select',
      click: () => item.go(), focus: () => describe(item.about()),
    }, h('span', null, item.label, h('i', 'ray')))),
  );
}

export class MainMenu implements Screen {
  readonly el: HTMLElement;
  private readonly caption = h('p', { class: 'menu-caption', 'aria-live': 'polite' });
  private readonly list: HTMLElement;
  /** Only there while a season is under way. */
  private readonly season: HTMLElement;

  /** The pass in the light of today. */
  private readonly view = h('img', { class: 'event-view', alt: '', decoding: 'async', draggable: 'false' });
  /** What the snow is like today. */
  private readonly event = h('span', 'event-text');
  private readonly marks = h('span', 'event-text event-marks');
  /** What has become of the gifts of the player. */
  private readonly news = h('span', { class: 'event-news', role: 'status', hidden: true });

  constructor(private readonly shell: Shell, hunt: () => void) {
    const items: Item[] = [
      { label: t.menu.race, about: () => raceSummary(shell), go: () => shell.startRace(), start: true },
      { label: t.menu.season, about: () => seasonSummary(shell), go: () => shell.open('season') },
      { label: t.menu.car, about: () => t.menu.carAbout(titleCase(vehicleOf(shell).name), say(paintOf(shell).name)), go: () => shell.open('vehicles') },
      { label: t.menu.track, about: () => `${titleCase(trackOf(shell).name)}, ${formatDistance(trackOf(shell).length)}`, go: () => shell.open('tracks') },
      { label: t.menu.garage, about: () => t.menu.garageAbout, go: () => shell.open('garage') },
      { label: t.menu.challenges, about: () => t.menu.challengesAbout, go: () => shell.open('challenges') },
      { label: t.menu.settings, about: () => t.menu.settingsAbout, go: () => shell.open('settings') },
    ];
    this.list = menuList(items, (text) => (this.caption.textContent = text));
    this.season = this.list.children[1] as HTMLElement;
    this.el = h('section', { class: 'page page-main', 'aria-label': t.menu.label },
      h('header', 'brand', wordmark('h1'), h('p', null, t.brand.tagline)),
      h('div', 'menu-block', this.list, this.caption),
      languageSwitch(shell.setLanguage),
      // Another one every day, so it stands where nobody has to look for it.
      h('button', { type: 'button', class: 'event', 'data-hover': true, 'data-sound': 'select', click: hunt },
        this.view,
        h('span', 'event-title', t.modes.snow.name),
        this.event,
        this.marks,
        this.news,
        h('i', 'ray')),
    );
  }

  first(): HTMLElement | null {
    return this.list.querySelector('button');
  }

  opened(): void {
    const today = dayOf(new Date());
    const kind = kindOfDay(today);
    this.view.src = stillOf(SNOW_PLACE.trackId, weatherOfKind(kind))!;
    this.event.textContent = `${dayName(today)}: ${t.snow.kinds[kind].name}`;
    const log = this.shell.logOfDay(today);
    fill(this.marks, taskMarks(log), h('span', null, streakText(log)));
    this.tell();
    this.shell.actions.setGarage('menu');
    const season = this.shell.championship.season !== null;
    this.season.hidden = !season;
    this.el.dataset.season = season ? '1' : '';
    if (!this.caption.textContent) this.caption.textContent = raceSummary(this.shell);
  }

  /** That somebody has dug out what the player has buried. It can also come while the page is open. */
  tell(): void {
    const news = this.shell.gifts?.news() ?? null;
    this.news.hidden = news === null;
    if (!news) return;
    const text = t.snow.gifts;
    fill(this.news, svg(PENNANT), h('span', null, (news.one ? text.people : text.times)(news.times), h('b', null, text.thanks(formatInt(news.points)))));
  }

  /** The top of the menu: nothing to go back to. */
  back(): void {
    this.first()?.focus();
  }
}

export class ChallengesScreen implements Screen {
  readonly el: HTMLElement;
  private readonly records = new Map<GameMode, HTMLElement>();
  private readonly seasonText: HTMLElement;
  private readonly list: HTMLElement;

  constructor(private readonly shell: Shell, open: (mode: GameMode) => void) {
    const { offered } = shell.championship;
    this.seasonText = h('span', 'card-text', t.modes.championship.rule);
    this.list = h('div', 'cards', ...challenges(offered).map((id) => {
      const available = id !== 'championship' || offered;
      const record = h('span', 'card-side', available ? '' : t.common.soon);
      this.records.set(id, record);
      return h('button', {
        type: 'button', class: 'card', 'data-hover': true, 'aria-disabled': available ? null : 'true',
        'data-sound': available ? 'select' : 'none', click: () => available && open(id),
      }, h('span', 'card-title', t.modes[id].name), record, id === 'championship' ? this.seasonText : h('span', 'card-text', t.modes[id].rule), h('i', 'ray'));
    }));
    this.el = h('section', { class: 'page', 'aria-label': t.menu.challenges }, h('div', 'column', heading(t.menu.challenges, () => shell.back()), this.list));
  }

  first(): HTMLElement | null {
    return this.list.querySelector('button');
  }

  opened(): void {
    const { id, name } = trackOf(this.shell);
    const best = this.shell.record(id, 'timeTrial');
    const drift = this.shell.record(id, 'drift')?.driftScore;
    // These start on the track that is chosen at the moment, so its name stands with the record.
    const show = (mode: GameMode, record = ''): void =>
      fill(this.records.get(mode)!, named('span', 'card-track', titleCase(name)), record);
    show('timeTrial', best ? t.best(formatTime(best.time)) : '');
    show('drift', drift ? t.best(t.points(formatInt(drift))) : '');
    show('free');
    const found = this.shell.record(SNOW_PLACE.trackId, 'snow')?.points;
    fill(this.records.get('snow')!, named('span', 'card-track', titleCase(trackOf(this.shell, SNOW_PLACE.trackId).name)), found ? t.best(t.points(formatInt(found))) : '');
    this.describeSeason();
  }

  /** The card says how far the season has come and where the player stands in it. */
  private describeSeason(): void {
    const { championship } = this.shell;
    if (!championship.offered) return;
    const { season } = championship;
    const side = this.records.get('championship')!;
    side.textContent = season ? seasonProgress(this.shell) : '';
    if (!season?.races.length) {
      this.seasonText.textContent = t.modes.championship.rule;
      return;
    }
    const table = championship.table();
    const mine = table.findIndex((row) => row.driver === PLAYER);
    const place = t.season.placed(t.season.place(mine + 1), t.points(formatInt(table[mine].points)));
    this.seasonText.textContent = championship.next ? `${place}. ${t.season.next}: ${titleCase(championship.next.name)}` : place;
  }

  back(): void {
    this.shell.back();
  }
}
