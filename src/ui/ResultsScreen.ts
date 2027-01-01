import type { HuntResults, PaintCard, RaceResults, TrackCard } from '../core/types';
import { say, t } from '../i18n';
import { SCALES } from '../racing/dragon';
import { findOfDay, meetings, SAOLA_PAGE } from '../racing/finds';
import { isThing, shortName } from '../racing/gifts';
import { HUNT_MEDALS } from '../racing/SnowHunt';
import { kindOfDay } from '../racing/snowKinds';
import { pointsOf } from '../racing/Championship';
import { button } from './controls';
import { fill, h, named, svg, type Child } from './dom';
import { duelOf, inviteButton, ownPoints } from './invite';
import { wordsOf } from './postcard';
import { findPicture, SCALE } from './findIcons';
import { formatDecimal, formatDelta, formatInt, formatTime, titleCase } from './format';
import { albumCount } from './AlbumScreen';
import { BoardPanel } from './BoardPanel';
import { dot, driverName } from './PointsTable';
import { reminderButton } from './reminder';
import type { Screen, Shell } from './screen';
import { MODES } from './text';
import { streakText, taskList } from './TaskList';
import { medalTimes } from './TrackSelect';
import { dayAfter, dayName, ticking, timeTo } from './today';

/** Milliseconds in which one can read what has become of a button before another one takes its place. */
const READ = 1500;

function stat(label: string, value: string, unit = ''): HTMLElement {
  return h('div', 'figure', h('dt', null, label), h('dd', null, value, unit && h('small', null, ` ${unit}`)));
}

/** A paint among what the snow gave: a drop of it. */
function paintDrop({ hex, edge }: PaintCard): HTMLElement {
  const drop = h('i', 'find paint-drop');
  drop.style.background = `linear-gradient(115deg, ${hex} 35%, ${edge ?? hex})`;
  return drop;
}

/** Scores of the medals of the snow mode, those that are reached lit. */
function huntMedals(points: number): HTMLElement {
  return h('div', 'medals', ...(['gold', 'silver', 'bronze'] as const).map((m) =>
    h('span', { class: 'medal-time', 'data-reached': points >= HUNT_MEDALS[m] },
      h('i', `sun sun-${m}`), h('span', 'medal-name', t.medalsShort[m]), h('b', null, formatInt(HUNT_MEDALS[m])))));
}

export class ResultsScreen implements Screen {
  readonly el: HTMLElement;
  private readonly left = h('div', 'result-main');
  private readonly right = h('div', 'result-side');
  private readonly found = h('div', 'found');
  private readonly board = new BoardPanel();
  /** The postcard of the run, small. */
  private readonly card = h('div', 'result-card');
  private readonly figures = h('dl', 'figures');
  private readonly actions = h('div', 'actions');
  private bury: HTMLButtonElement | null = null;
  /** The word for tomorrow has been on this page before. */
  private offered = false;

  /** `leave` goes to the menu and opens a page there. */
  constructor(private readonly shell: Shell, private readonly leave: (page: 'tracks' | 'season') => void) {
    this.el = h('section', { class: 'page page-results', 'aria-label': t.results.label }, this.left, this.right, this.found, this.figures, this.actions, this.card);
  }

  first(): HTMLElement | null {
    return this.actions.querySelector('button');
  }

  back(): void {
    this.shell.actions.uiSound('back');
    this.shell.actions.quitToMenu();
  }

  /** The next track of the list that is open, after the last one the first. */
  private following(trackId: string): TrackCard | null {
    const open = this.shell.catalog.tracks.filter((track) => track.available);
    return open.length > 1 ? open[(open.findIndex((track) => track.id === trackId) + 1) % open.length] : null;
  }

  private offer(r: RaceResults): void {
    const { actions, selection, weathers } = this.shell;
    const look = actions.hasReplay() && button(t.replay.name, () => this.shell.open('replay'));
    const again = (kind: 'primary' | 'plain', label: string): HTMLButtonElement => button(label, () => actions.restart(), { kind, sound: 'start' });
    const menu = button(t.results.menu, () => actions.quitToMenu(), { sound: 'back' });
    if (r.config.mode === 'championship') {
      fill(this.actions, button(t.season.table, () => this.leave('season'), { kind: 'primary' }), again('plain', t.results.again), look, menu);
      return;
    }
    if (r.hunt) {
      // The postcard is the way to a friend. Without a picture the link stands here by itself.
      const code = r.hunt.card ? null : duelOf(r, r.hunt);
      fill(this.actions,
        again('primary', t.results.again),
        button(`${t.snow.album} ${albumCount(this.shell)}`, () => this.shell.open('album')), code ? inviteButton(this.shell, code, ownPoints(r.hunt)) : r.hunt.today && this.tomorrow(), menu);
      return;
    }
    const next = r.config.mode === 'quick' ? this.following(r.config.trackId) : null;
    fill(this.actions,
      again('primary', t.results.again),
      next && button(t.results.next(titleCase(next.name)), () => {
        selection.trackId = next.id;
        selection.weatherId = weathers[next.id] ?? next.weather;
        this.shell.startRace();
      }, { sound: 'start' }),
      button(t.results.otherTrack, () => this.leave('tracks')), look, menu);
  }

  /**
   * One place for the two things that bring somebody back: the word for tomorrow, and the gift for others. The gift comes
   * once the word is on its way, or when it was offered before.
   */
  private tomorrow(): HTMLElement | null {
    const { gifts, finds } = this.shell;
    this.bury = gifts?.open() && Object.keys(finds).some(isThing) ? button(t.snow.gifts.bury, () => this.shell.open('bury')) : null;
    const { bury } = this;
    if (bury && this.offered) return bury;
    this.offered = true;
    return reminderButton(this.shell, (asked) => {
      if (bury) setTimeout(() => {
        if (!asked.isConnected) return;
        // A button that was pressed has lost the focus when it went out.
        const idle = !this.el.contains(document.activeElement);
        asked.replaceWith(bury);
        if (idle) bury.focus({ preventScroll: true });
      }, READ);
    }) ?? bury;
  }

  /** Back from the page of the gift. */
  opened(): void {
    if (this.bury?.isConnected && !this.shell.gifts!.open()) this.bury.remove();
  }

  show(r: RaceResults): void {
    this.offer(r);
    this.el.dataset.hunt = r.hunt ? '1' : '';
    fill(this.found);
    fill(this.card);
    if (r.hunt) {
      this.showHunt(r, r.hunt);
      return;
    }
    // Missing when another tab has driven the season on meanwhile: then this race did not count.
    const { latest } = this.shell.championship;
    const race = r.config.mode === 'championship' && latest?.trackId === r.config.trackId ? latest : null;
    const points = race && pointsOf(race);
    const mode = MODES[r.config.mode];
    const medals = this.shell.catalog.tracks.find((track) => track.id === r.config.trackId)?.medals ?? null;
    const facts = [t.modes[r.config.mode].name];
    if (r.config.season) facts.push(t.season.round(r.config.season.round, r.config.season.rounds));
    if (!mode.solo) facts.push(t.difficulty[r.config.difficulty]);
    const isDrift = r.driftTarget !== null;
    const passed = isDrift && r.driftScore >= r.driftTarget!;

    let hero: Child;
    if (isDrift) hero = h('p', 'hero hero-score', formatInt(r.driftScore), h('small', null, t.pointsUnit));
    else if (mode.solo) hero = h('p', 'hero hero-time', formatTime(r.time));
    else {
      const { before, after } = t.race.placeParts(r.position, r.standings.length);
      hero = h('p', 'hero', before && h('span', 'hero-word', before), String(r.position), h('small', null, after));
    }

    // In whole milliseconds, like the times on the screen: what reads the same is the same.
    const gap = r.previousBest === null ? null : (Math.round(r.time * 1000) - Math.round(r.previousBest * 1000)) / 1000;
    // Every car has records of its own.
    const first = t.results.firstRecord(titleCase(r.standings.find((s) => s.isPlayer)!.vehicleName));
    let verdict: string;
    if (r.isRecord) verdict = gap === null ? first : t.results.faster(formatDecimal(Math.abs(gap), 3));
    else if (gap === 0) verdict = t.results.equal;
    else verdict = gap === null ? '' : t.results.slower(formatDecimal(gap, 3));

    let score = '';
    if (isDrift) {
      const best = r.previousDriftScore ?? null;
      if (best === null) score = r.isRecord && r.driftScore > 0 ? first : '';
      else score = r.isRecord ? t.results.betterScore(formatInt(r.driftScore - best)) : t.results.record(formatInt(best));
    }

    fill(this.left,
      h('p', 'result-facts', named('span', null, titleCase(r.trackName)), ...facts.map((f) => h('span', null, f))),
      hero,
      (isDrift || !mode.solo) && h('p', 'result-time', formatTime(r.time)),
      score && h('p', 'result-time', score),
      isDrift
        ? h('p', { class: 'verdict', 'data-good': passed }, passed ? t.results.targetReached(formatInt(r.driftTarget!)) : t.results.targetMissed(formatInt(r.driftTarget!), formatInt(r.driftTarget! - r.driftScore)), h('i', 'ray'))
        : verdict && h('p', { class: 'verdict', 'data-good': r.isRecord }, verdict, h('i', 'ray')),
      !isDrift && h('div', 'award',
        r.medal && h('p', 'award-medal', h('i', `sun sun-${r.medal}`), t.medals[r.medal]),
        medals && medalTimes(medals, r.time)),
    );

    const rows = r.standings.map((s, i) => h('tr', { 'data-me': s.isPlayer },
      h('td', null, String(i + 1)),
      h('th', { scope: 'row', lang: s.isPlayer ? null : 'vi' }, dot(s.colorHex), s.isPlayer ? t.you : s.name),
      named('td', 'standing-car', titleCase(s.vehicleName)),
      h('td', null, s.time === null ? t.results.notFinished : i === 0 || r.standings[0].time === null ? formatTime(s.time) : formatDelta(s.time - r.standings[0].time, 3)),
      points && h('td', 'standing-points', race.sprint === s.driver && h('i', { class: 'sprint-mark', role: 'img', 'aria-label': t.season.sprints }), `+${points.get(s.driver) ?? 0}`)));
    fill(this.right,
      rows.length > 1 && h('table', { class: 'standings', 'data-points': points !== null }, h('caption', null, t.results.standings), h('tbody', null, ...rows)),
      race?.sprint && h('p', 'sprint-line', h('i', 'sprint-mark'), t.season.sprint(driverName(race.sprint), t.seconds(formatDecimal(race.sprintTime!, 2))), h('b', null, '+1')));
    fill(this.figures,
      stat(t.results.topSpeed, formatInt(r.topSpeedKmh), 'km/h'),
      stat(t.results.drift, formatInt(r.driftMeters), 'm'),
      // Most roads have no ramp: a zero there would look like something missed.
      r.airTime >= 0.05 && stat(t.results.air, formatDecimal(r.airTime), t.secondsUnit),
      !mode.solo && stat(t.results.overtakes, formatInt(r.overtakes)),
      stat(t.results.collisions, formatInt(r.collisions)));
    // Alone on the road there is no table: the right half is left to the landscape.
    this.el.dataset.solo = mode.solo ? '1' : '';
  }

  /** The snow mode: points, what is missing to the next medal, and everything that was found. */
  private showHunt(r: RaceResults, hunt: HuntResults): void {
    const text = t.snow.results;
    const { points, medal, today } = hunt;
    const next = medal === 'gold' ? null : medal === 'silver' ? 'gold' : medal === 'bronze' ? 'silver' : 'bronze';
    // Something to come back for.
    const after = today && dayAfter(today.day);
    const coming = after && kindOfDay(after) !== hunt.kind && t.snow.kinds[kindOfDay(after)].name;
    // The snow of the day is compared with itself, any other with the best run in this car.
    const best = today ? today.best : r.previousPoints;
    const record = best === null ? '' : points > best ? t.results.betterScore(formatInt(points - best)) : today ? t.snow.todayBest(formatInt(best)) : t.results.record(formatInt(best));
    const { duel } = hunt;
    const against = duel === undefined ? '' : points > duel ? t.snow.duel.won(formatInt(points - duel), formatInt(duel)) : points < duel ? t.snow.duel.lost(formatInt(duel - points), formatInt(duel)) : t.snow.duel.even;
    fill(this.left,
      h('p', 'result-facts', h('span', null, t.modes.snow.name), h('span', null, t.snow.kinds[hunt.kind].name), today ? h('span', null, dayName(today.day)) : named('span', null, titleCase(r.trackName))),
      h('p', 'hero hero-score', formatInt(points), h('small', null, t.pointsUnit)),
      h('p', 'result-time', formatTime(r.time), hunt.timeBonus > 0 && h('small', null, h('span', hunt.giftBonus > 0 ? 'bonus-word' : null, `${text.time} `), `+${formatInt(hunt.timeBonus)}`), hunt.giftBonus > 0 && h('small', null, `${t.snow.gifts.bonus} +${formatInt(hunt.giftBonus)}`)),
      (record || coming) && h('p', 'result-best', record && h('span', null, record), coming && h('span', null, ticking('span', null, () => { const time = timeTo(after!); return time === null ? t.snow.here : t.snow.coming(time); }), h('b', null, coming))),
      against ? h('p', { class: 'verdict', 'data-good': points > duel! }, against, h('i', 'ray')) : h('p', { class: 'verdict', 'data-good': medal !== null }, next ? text.toMedal[next](formatInt(HUNT_MEDALS[next] - points)) : text.top, h('i', 'ray')),
      h('div', 'award', medal && h('p', 'award-medal', h('i', `sun sun-${medal}`), t.medals[medal]), huntMedals(points)));
    fill(this.right);
    const fresh = new Set(hunt.fresh);
    // Every meeting brings a paint of the garage nearer.
    const paint = hunt.saola && this.shell.catalog.paints.find((p) => p.saola && p.saola >= meetings(this.shell.finds));
    const met = meetings(this.shell.finds);
    const list = [...(hunt.saola ? [SAOLA_PAGE] : []), ...hunt.finds].sort((a, b) => Number(fresh.has(b)) - Number(fresh.has(a)));
    this.shell.found = [...new Set([...list, ...hunt.gifts.map(({ thing }) => thing)])];
    const givers = [...new Set(hunt.gifts.map(({ by }) => shortName(by || t.snow.gifts.somebody)))];
    // What only this day holds still lies up there.
    const special = today && findOfDay(today.day);
    const left = special && !this.shell.finds[special];
    fill(this.found,
      today && h('div', 'found-tasks', h('p', 'found-title', t.snow.tasksRow, streakText(today.log) && h('b', null, streakText(today.log))), taskList(today.log, today.before)),
      h('p', 'found-title', list.length || hunt.gifts.length ? text.found : text.nothing, givers.length > 0 && h('b', null, t.snow.gifts.givers(givers[0], givers.length - 1))),
      h('div', 'found-list', paint && paint.saola === met && h('span', { class: 'found-item', 'data-fresh': true }, paintDrop(paint), h('span', null, t.snow.results.newPaint(say(paint.name))), h('b', null, t.snow.fresher)),
        ...hunt.gifts.map(({ thing, by }) => h('span', { class: 'found-item', 'data-fresh': fresh.has(thing), 'data-gift': true }, findPicture(thing),
          h('span', null, t.snow.gifts.from(shortName(by || t.snow.gifts.somebody))), fresh.has(thing) && h('b', null, t.snow.fresher))),
        ...list.map((id) => h('span', { class: 'found-item', 'data-fresh': fresh.has(id) },
        findPicture(id), h('span', null, t.finds[id].name), fresh.has(id) && h('b', null, t.snow.fresher))),
        hunt.scales && (hunt.scale || (!hunt.scales.today && hunt.scales.count < SCALES)) && h('span', { class: 'found-item', 'data-fresh': hunt.scales.fresh, 'data-missing': !hunt.scale }, svg(SCALE),
          h('span', null, hunt.scale ? t.snow.dragon.scale(hunt.scales.count, SCALES) : t.snow.dragon.missing), hunt.scales.fresh && h('b', null, t.snow.fresher)),
        left && h('span', { class: 'found-item', 'data-missing': true }, findPicture(special), h('span', null, t.snow.onlyToday))),
      this.board.el);
    if (this.shell.board && today?.board) void this.board.show(today.board);
    else this.board.hide();
    fill(this.figures,
      stat(text.heaps, `${hunt.opened}/${hunt.heaps}`),
      stat(text.trails, `${hunt.trails}/${hunt.laid}`),
      stat(text.avalanche, hunt.avalanche === 'buried' ? text.buried : hunt.escapes > 1 ? `${text.escaped} ×${hunt.escapes}` : text.escaped, hunt.avalanche === 'escaped' && hunt.closest !== null ? `(${formatInt(hunt.closest)} m)` : ''),
      stat(text.saola, hunt.saola ? text.met : text.unseen, paint ? text.forPaint(met, paint.saola!) : ''));
    this.el.dataset.solo = '1';
    this.shell.card = hunt.card ? { card: hunt.card, hunt, code: duelOf(r, hunt) } : null;
    if (hunt.card) {
      const open = (): void => this.shell.open('postcard');
      const { share } = t.snow.card;
      fill(this.card, h('button', { type: 'button', 'data-hover': true, 'data-sound': 'select', 'aria-label': `${share}: ${wordsOf(hunt.card, hunt)}`, click: open }, hunt.card.picture, h('span', null, share)));
    }
  }
}
