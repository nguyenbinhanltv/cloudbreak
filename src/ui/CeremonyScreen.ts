import { RIVALS } from '../config/Rivals';
import { t } from '../i18n';
import { PLAYER } from '../racing/Championship';
import { button } from './controls';
import { fill, h, named, type Child } from './dom';
import { formatInt, formatTime, titleCase } from './format';
import { paintOf } from './MainMenu';
import { play } from './motion';
import { driverName, PointsTable } from './PointsTable';
import type { Screen, Shell } from './screen';
import { seasonResult } from './SeasonScreen';

const figure = (label: string, value: Child): HTMLElement => h('div', 'figure', h('dt', null, label), h('dd', null, value));

/** The end of a season: the champion's car and the cup in the garage, his name, the final table and the player's own season. */
export class CeremonyScreen implements Screen {
  readonly el: HTMLElement;
  private readonly head = h('header', 'podium-head');
  private readonly table = h('div', 'season-table');
  private readonly figures = h('dl', 'figures');
  private readonly best = h('p', 'podium-best');
  private readonly again: HTMLButtonElement;

  constructor(private readonly shell: Shell) {
    this.again = button(t.season.another, () => shell.back(), { kind: 'primary' });
    this.el = h('section', { class: 'page page-podium', 'aria-label': t.season.ceremony },
      this.head, this.table, this.figures, this.best,
      h('div', 'actions', this.again, button(t.results.menu, () => shell.actions.quitToMenu(), { sound: 'back' })));
  }

  first(): HTMLElement | null {
    return this.again;
  }

  back(): void {
    this.shell.actions.uiSound('back');
    this.shell.actions.quitToMenu();
  }

  opened(): void {
    const { shell } = this;
    const { championship, actions, catalog } = shell;
    const end = championship.last;
    if (!end) return;
    const { season, table, previous, isBest } = end;
    const champion = table[0].driver;
    const mine = table.findIndex((row) => row.driver === PLAYER);
    const me = table[mine];
    const won = champion === PLAYER;

    actions.setGarage('podium');
    const rival = RIVALS.find((r) => r.id === champion);
    // The player's own car stands there as he drove it in the last race.
    if (rival) actions.showWinner(championship.carOf(champion, season), rival.paintHex, false);
    else actions.showWinner(season.races[season.races.length - 1].vehicleId, paintOf(shell).hex, true);

    const points = (n: number): string => t.points(formatInt(n));
    const ahead = table[0].points - table[1].points;
    this.el.dataset.won = won ? '1' : '';
    const name = won ? h('h2', null, t.season.youWon) : named('h2', null, driverName(champion));
    fill(this.head,
      h('p', 'result-facts', ...[t.season.champion, t.difficulty[season.difficulty], t.season.races(season.races.length)].map((f) => h('span', null, f))),
      h('div', 'podium-name', won && h('i', 'sun sun-gold'), name, h('i', 'ray')),
      h('p', 'podium-text', won ? (ahead > 0 ? t.season.lead(points(ahead)) : t.season.level) : (ahead > 0 ? t.season.wonBy : t.season.wonByPlaces)(points(table[0].points))),
      // The medal is the player's: it stands by his place, not by the name of the champion.
      !won && h('p', 'podium-mine', mine < 3 && h('i', `sun sun-${mine === 1 ? 'silver' : 'bronze'}`), t.season.yourPlace(mine + 1, points(me.points))));
    fill(this.table, h('h3', 'points-title', t.season.finalTable), new PointsTable(table, paintOf(shell).hex).el);

    const bests = season.races.filter((r) => r.record).map((r) => titleCase(catalog.tracks.find((x) => x.id === r.trackId)?.name ?? ''));
    const places = (upTo: number): string => String(me.places.filter((p) => p > 0 && p <= upTo).length);
    fill(this.figures,
      figure(t.season.wins, places(1)),
      figure(t.season.podiums, places(3)),
      figure(t.season.sprints, String(me.sprints)),
      figure(t.season.bests, String(bests.length)),
      figure(t.season.driven, formatTime(season.races.reduce((sum, r) => sum + r.time, 0))));
    const best = !previous ? t.season.first : isBest ? t.season.newBest : t.season.best(seasonResult(previous));
    fill(this.best, h('span', { 'data-good': isBest && previous !== null }, best), bests.length > 0 && h('span', null, `${t.season.bests}: ${bests.join(', ')}`));
    for (const [i, el] of [...this.head.children].entries()) {
      play(el, [{ opacity: 0, transform: 'translateY(.35em)' }, { opacity: 1, transform: 'none' }], 700 + i * 260);
    }
  }

  closed(): void {
    const { actions, selection } = this.shell;
    actions.setGarage('menu');
    actions.previewVehicle(selection.vehicleId, selection.paintId);
  }
}
