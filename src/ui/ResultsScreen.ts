import type { RaceResults, TrackCard } from '../core/types';
import { t } from '../i18n';
import { pointsOf } from '../racing/Championship';
import { button } from './controls';
import { fill, h, named, type Child } from './dom';
import { formatDecimal, formatDelta, formatInt, formatTime, titleCase } from './format';
import { dot, driverName } from './PointsTable';
import type { Screen, Shell } from './screen';
import { MODES } from './text';
import { medalTimes } from './TrackSelect';

function stat(label: string, value: string, unit = ''): HTMLElement {
  return h('div', 'figure', h('dt', null, label), h('dd', null, value, unit && h('small', null, ` ${unit}`)));
}

export class ResultsScreen implements Screen {
  readonly el: HTMLElement;
  private readonly left = h('div', 'result-main');
  private readonly right = h('div', 'result-side');
  private readonly figures = h('dl', 'figures');
  private readonly actions = h('div', 'actions');

  /** `leave` goes to the menu and opens a page there. */
  constructor(private readonly shell: Shell, private readonly leave: (page: 'tracks' | 'season') => void) {
    this.el = h('section', { class: 'page page-results', 'aria-label': t.results.label }, this.left, this.right, this.figures, this.actions);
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
    const again = (kind: 'primary' | 'plain', label: string): HTMLButtonElement => button(label, () => actions.restart(), { kind, sound: 'start' });
    const menu = button(t.results.menu, () => actions.quitToMenu(), { sound: 'back' });
    if (r.config.mode === 'championship') {
      fill(this.actions, button(t.season.table, () => this.leave('season'), { kind: 'primary' }), again('plain', t.results.again), menu);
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
      button(t.results.otherTrack, () => this.leave('tracks')), menu);
  }

  show(r: RaceResults): void {
    this.offer(r);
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
}
