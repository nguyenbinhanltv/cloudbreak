import type { BoardPage, BoardRow } from '../host/Host';
import { t } from '../i18n';
import { fill, h } from './dom';
import { formatInt } from './format';

/** The best of everybody on the snow of the day. Takes no room where there is no such list, or when it cannot be had. */
export class BoardPanel {
  readonly el = h('div', { class: 'board', 'aria-live': 'polite' });
  /** Rises with every request, so that a late answer does not take the place of a newer one. */
  private ticket = 0;

  constructor() {
    this.hide();
  }

  hide(): void {
    this.ticket++;
    this.el.hidden = true;
  }

  async show(page: Promise<BoardPage | null>): Promise<void> {
    const ticket = ++this.ticket;
    this.el.hidden = false;
    // Nothing jumps when the names arrive.
    if (!this.el.firstChild) fill(this.el, h('p', 'board-title', t.snow.board.title), h('p', 'board-note', t.snow.board.wait));
    const got = await page.catch(() => null);
    if (ticket !== this.ticket) return;
    if (!got) {
      this.hide();
      return;
    }
    const { rows, mine, total } = got;
    // Whoever is not among the first stands below them, with their own place.
    const list = mine && !rows.some((r) => r.me) ? [...rows.slice(0, -1), mine] : rows;
    fill(this.el,
      h('p', 'board-title', t.snow.board.title, mine && h('span', null, t.snow.board.place(formatInt(mine.rank), formatInt(Math.max(total, mine.rank))))),
      list.length ? h('ol', 'board-list', ...list.map(row)) : h('p', 'board-note', t.snow.board.first));
  }
}

const row = ({ rank, name, points, me }: BoardRow): HTMLElement =>
  h('li', { 'data-me': me }, h('span', 'board-rank', formatInt(rank)), h('span', 'board-name', me ? t.you : name || t.snow.board.guest), h('b', null, formatInt(points)));
