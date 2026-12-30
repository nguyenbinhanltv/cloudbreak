import { t } from '../i18n';
import { ALBUM, daysUntil, SAOLA_PAGE } from '../racing/finds';
import { dayOf } from '../racing/SnowHunt';
import { heading } from './controls';
import { fill, h } from './dom';
import { findPicture } from './findIcons';
import { formatInt } from './format';
import type { Screen, Shell } from './screen';

/** How many pages of the album are filled. */
export const albumCount = (shell: Shell): string => t.snow.albumCount(ALBUM.filter((id) => shell.finds[id]).length, ALBUM.length);

/** Everything the snow has given back: a picture for each, and a shadow for what still lies on the pass. */
export class AlbumScreen implements Screen {
  readonly el: HTMLElement;
  private readonly count = h('p', 'heading-detail');
  private readonly grid = h('div', { class: 'album', role: 'group', 'aria-label': t.snow.album });
  private readonly detail = h('div', { class: 'album-detail', 'aria-live': 'polite' });
  private shown = '';
  private today = '';

  constructor(private readonly shell: Shell) {
    this.el = h('section', { class: 'page page-album', 'aria-label': t.snow.album },
      h('div', 'album-head', heading(t.snow.album, () => shell.back(), this.count)), this.grid, this.detail);
  }

  first(): HTMLElement | null {
    return this.grid.querySelector('button');
  }

  opened(): void {
    this.count.textContent = `${albumCount(this.shell)}. ${t.snow.albumAbout}`;
    this.today = dayOf(new Date());
    fill(this.grid, ...ALBUM.map((id) => {
      const known = !!this.shell.finds[id];
      const today = daysUntil(id, this.today) === 0;
      return h('button', {
        type: 'button', class: 'album-page', 'data-known': known, 'data-today': today, 'data-hover': true, 'data-sound': 'none', 'data-id': id,
        'aria-label': [known ? t.finds[id].name : t.snow.missing, today && t.snow.onlyToday].filter(Boolean).join('. '), focus: () => this.show(id), click: () => this.show(id),
      }, findPicture(id), today && h('b', null, t.snow.onlyToday), h('i', 'ray'));
    }));
    this.shown = '';
    this.show(ALBUM[0]);
  }

  private show(id: string): void {
    if (id === this.shown) return;
    this.shown = id;
    const times = this.shell.finds[id] ?? 0;
    const picture = findPicture(id);
    const days = daysUntil(id, this.today);
    const missing = id === SAOLA_PAGE ? t.snow.missingSaola : days === null ? t.snow.missingAbout : days ? t.snow.missingDay(days) : t.snow.missingToday;
    this.detail.dataset.known = times ? '1' : '';
    fill(this.detail, picture,
      h('div', null,
        h('h3', null, times ? t.finds[id].name : t.snow.missing, times > 1 && h('small', null, `×${formatInt(times)}`)),
        h('p', null, times ? t.finds[id].about : missing)));
  }

  back(): void {
    this.shell.back();
  }
}
