import type { Difficulty, GameMode, TrackCard, TrackRecord } from '../core/types';
import { say, t } from '../i18n';
import { BOARD_ROWS, SNOW_PLACE } from '../config/GameConfig';
import { dayOf } from '../racing/SnowHunt';
import { kindOfDay } from '../racing/snowKinds';
import { albumCount } from './AlbumScreen';
import { BoardPanel } from './BoardPanel';
import { button, ChoiceRow, heading, RadioGroup, strokes } from './controls';
import { fill, h, named } from './dom';
import { formatDistance, formatInt, formatTime, titleCase } from './format';
import { trackOf } from './MainMenu';
import { trackOutline } from './outline';
import type { Screen, Shell } from './screen';
import { Still } from './Still';
import { streakText, taskList } from './TaskList';
import { difficulties, MODES, RACE_MODES, type Medal } from './text';
import { dayAfter, dayName, ticking, timeTo } from './today';
import { tetOf } from '../racing/tet';

/** Medal times as three small suns. */
export function medalTimes(medals: TrackCard['medals'], reached: number | null): HTMLElement {
  return h('div', 'medals', ...(['gold', 'silver', 'bronze'] as const satisfies readonly Medal[]).map((m) =>
    h('span', { class: 'medal-time', 'data-reached': reached !== null && reached <= medals[m] },
      h('i', `sun sun-${m}`), h('span', 'medal-name', t.medalsShort[m]), h('b', null, formatTime(medals[m], Number.isInteger(medals[m]) ? 0 : 3)))));
}

function fact(label: string, ...value: (Node | string)[]): HTMLElement {
  return h('div', 'fact', h('dt', null, label), h('dd', null, ...value));
}

/** Track list on the left, on the right the road drawn as a horizon in front of a picture of the place. */
export class TracksScreen implements Screen {
  readonly el: HTMLElement;
  private readonly still = new Still();
  private readonly detail = h('div', { class: 'track-detail', 'aria-live': 'polite' });
  private readonly group: RadioGroup;
  private shown = -1;
  private armed = -1;

  constructor(private readonly shell: Shell) {
    const { tracks } = shell.catalog;
    const rows = tracks.map((track, i) => h('button', {
      type: 'button', class: 'line', 'data-hover': true, 'data-soon': !track.available, 'data-sound': track.available ? 'select' : 'none',
      focus: () => this.show(i),
      pointerdown: () => (this.armed = this.shown),
      // A finger's first tap only shows the track; with a mouse or keys it is already shown.
      click: (event: MouseEvent) => {
        if (track.available && (event.detail === 0 || this.armed === i)) this.confirm(i);
      },
    }, named('span', 'line-name', titleCase(track.name)), h('span', 'line-side', track.available ? formatDistance(track.length) : t.common.soon), h('i', 'ray')));
    const list = h('div', { class: 'lines', 'aria-label': t.tracks.list }, ...rows);
    this.group = new RadioGroup(list, rows, 0, () => undefined, true);
    this.el = h('section', { class: 'page page-wide', 'aria-label': t.tracks.title }, this.still.el,
      h('div', 'column', heading(t.tracks.title, () => shell.back()), list), this.detail);
  }

  first(): HTMLElement | null {
    return this.group.current ?? null;
  }

  opened(): void {
    const index = Math.max(0, this.shell.catalog.tracks.findIndex((track) => track.id === this.shell.selection.trackId));
    this.group.set(index);
    this.shown = -1;
    this.show(index);
  }

  back(): void {
    this.shell.back();
  }

  private confirm(index: number): void {
    const { selection, weathers, catalog } = this.shell;
    const track = catalog.tracks[index];
    // The snow lies on one pass only: whoever takes another one wants to race there.
    if (selection.mode === 'snow' && track.id !== SNOW_PLACE.trackId) selection.mode = 'quick';
    selection.trackId = track.id;
    selection.weatherId = weathers[track.id] ?? track.weather;
    this.shell.open('setup');
  }

  private show(index: number): void {
    if (index === this.shown) return;
    this.shown = index;
    this.group.set(index);
    const track = this.shell.catalog.tracks[index];
    this.still.show(track.id);
    const { vehicles } = this.shell.catalog;
    const fastest = (vehicleId?: string): TrackRecord | undefined =>
      (['quick', 'timeTrial'] as const).map((mode) => this.shell.record(track.id, mode, vehicleId)).filter((r) => r !== null).sort((a, b) => a.time - b.time)[0];
    const best = fastest();
    const record = best?.time ?? null;
    // The best of all cars, and behind it the one of the car that waits in the garage.
    const nameOf = (run: TrackRecord | undefined): string => titleCase(vehicles.find((v) => v.id === run?.vehicleId)?.name ?? '');
    const mine = fastest(this.shell.selection.vehicleId);
    const cars = vehicles.length < 2 || !best ? [] : [named('small', 'record-car', nameOf(best))];
    if (cars.length && mine && mine.vehicleId !== best?.vehicleId) cars.push(h('small', 'record-car record-mine', formatTime(mine.time), ' ', named('span', null, nameOf(mine))));
    fill(this.detail,
      h('div', 'track-head',
        named('h3', null, titleCase(track.name)),
        h('p', 'track-subtitle', say(track.subtitle)),
        h('p', 'track-text', say(track.description))),
      ...(track.available
        ? [
            trackOutline(track, 'glint') ?? h('div', 'plan-box'),
            h('dl', 'facts',
              fact(t.tracks.length, formatDistance(track.length)),
              fact(t.tracks.difficulty, t.tracks.levels[track.difficulty], strokes(track.difficulty)),
              fact(t.tracks.record, record === null ? t.tracks.noRecord : formatTime(record), ...cars),
              fact(t.tracks.medals, medalTimes(track.medals, record))),
            h('div', 'actions', button(t.tracks.choose, () => this.confirm(index), { kind: 'primary' })),
          ]
        : [h('div', 'soon', h('p', 'soon-label', t.common.soon), named('p', 'soon-region', track.region), h('p', 'soon-text', t.tracks.planned(t.tracks.levels[track.difficulty]), strokes(track.difficulty)))]),
    );
  }
}

/** Mode, difficulty, opponents and weather, then the start. */
export class SetupScreen implements Screen {
  readonly el: HTMLElement;
  private readonly title = h('p', 'heading-detail');
  private readonly mode: ChoiceRow<GameMode>;
  private readonly difficulty: ChoiceRow<Difficulty>;
  private readonly opponents: ChoiceRow<number>;
  private readonly weather: ChoiceRow<string>;
  /** Snow mode only: the snow of the day, or another one each time. */
  private readonly snow: ChoiceRow<boolean>;
  private readonly tasks: HTMLElement;
  private readonly album: HTMLButtonElement;
  private readonly board = new BoardPanel();
  private readonly go: HTMLButtonElement;
  /** Mode to return to when the page was opened for a challenge and left without starting it. */
  private before: GameMode | null = null;

  constructor(private readonly shell: Shell) {
    const { selection, catalog } = shell;
    this.mode = new ChoiceRow({
      label: t.setup.mode, value: selection.mode, options: RACE_MODES.map((value) => ({ value, label: t.modes[value].short })), note: '',
      change: (value) => {
        selection.mode = value;
        this.before = null;
        this.sync();
      },
    });
    this.difficulty = new ChoiceRow({ label: t.setup.difficulty, value: selection.difficulty, options: difficulties(), change: (value) => (selection.difficulty = value) });
    this.opponents = new ChoiceRow({
      label: t.setup.opponents, value: selection.opponents, options: [1, 2, 3, 4, 5, 6, 7].map((value) => ({ value, label: String(value) })),
      change: (value) => (selection.opponents = value),
    });
    this.weather = new ChoiceRow({
      label: t.setup.weather, value: selection.weatherId, options: catalog.weathers.map((w) => ({ value: w.id, label: t.weathers[w.id] ?? w.id })),
      change: (value) => (selection.weatherId = shell.weathers[selection.trackId] = value),
    });
    this.snow = new ChoiceRow({
      label: t.snow.row, value: shell.snowToday, options: [{ value: true, label: t.snow.today }, { value: false, label: t.snow.fresh }], note: '',
      change: (value) => {
        shell.snowToday = value;
        this.sync();
      },
    });
    this.tasks = h('div', 'row row-tasks');
    this.album = button('', () => shell.open('album'));
    this.go = button(t.setup.start, () => shell.startRace(), { kind: 'primary', sound: 'start' });
    this.el = h('section', { class: 'page', 'aria-label': t.setup.title },
      h('div', 'column',
        heading(t.setup.title, () => this.back(), this.title),
        h('div', 'rows', this.mode.el, this.difficulty.el, this.opponents.el, this.weather.el, this.snow.el, this.tasks)),
      h('div', 'actions', this.go, this.album), this.board.el,
    );
  }

  /** Opened from "Challenges" with a mode already chosen. */
  prepare(mode: GameMode): void {
    this.before = this.shell.selection.mode;
    this.shell.selection.mode = mode;
  }

  first(): HTMLElement | null {
    return this.go;
  }

  opened(): void {
    const { selection, catalog } = this.shell;
    this.mode.set(selection.mode);
    this.difficulty.set(selection.difficulty);
    this.opponents.set(selection.opponents);
    this.weather.offer((id) => catalog.weathers.find((w) => w.id === id)?.only?.includes(selection.trackId) ?? true);
    this.weather.set(selection.weatherId);
    this.snow.set(this.shell.snowToday);
    this.sync();
  }

  back(): void {
    if (this.before) this.shell.selection.mode = this.before;
    this.shell.back();
  }

  /** Also when the race starts: what was started is what the player has chosen. */
  closed(): void {
    this.before = null;
  }

  private sync(): void {
    const { mode } = this.shell.selection;
    this.mode.setNote(t.modes[mode].rule);
    this.difficulty.hidden = this.opponents.hidden = MODES[mode].solo;
    const snow = mode === 'snow';
    this.weather.hidden = snow;
    this.snow.hidden = this.album.hidden = !snow;
    this.tasks.hidden = !snow || !this.shell.snowToday;
    // This mode has a road of its own, whichever is chosen for the others.
    const track = trackOf(this.shell, snow ? SNOW_PLACE.trackId : undefined);
    this.title.textContent = `${titleCase(track.name)}, ${formatDistance(track.length)}`;
    const { board, snowToday } = this.shell;
    if (snow && snowToday && board) void this.board.show(board.top(BOARD_ROWS));
    else this.board.hide();
    if (!snow) return;
    this.album.textContent = `${t.snow.album} ${albumCount(this.shell)}`;
    if (!this.shell.snowToday) return this.snow.setNote(t.snow.freshNote);
    const today = dayOf(new Date());
    const log = this.shell.logOfDay(today);
    const left = ticking('small', null, () => {
      // The new snow has come while the player was looking.
      if (this.el.dataset.open === '1' && dayOf(new Date()) !== today) queueMicrotask(() => this.sync());
      return t.snow.tasksLeft(timeTo(dayAfter(today)) ?? t.snow.minutes(1));
    });
    fill(this.tasks, h('div', 'row-label', h('span', null, t.snow.tasksRow), left, streakText(log) && h('b', null, streakText(log))), h('div', 'row-list', taskList(log)),
      h('p', 'row-note', t.snow.tasksNote));
    const best = this.shell.bestOfDay(today);
    const { name, about } = t.snow.kinds[kindOfDay(today)];
    this.snow.setNote(`${tetOf(today) === null ? '' : `${dayName(today)}. `}${name}. ${about} ${best !== null ? t.snow.todayBest(formatInt(best)) : t.snow.todayNote}`);
  }
}
