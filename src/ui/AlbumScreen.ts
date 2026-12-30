import { t } from '../i18n';
import { ALBUM, SAOLA_PAGE } from '../racing/finds';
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

  constructor(private readonly shell: Shell) {
    this.el = h('section', { class: 'page page-album', 'aria-label': t.snow.album },
      h('div', 'album-head', heading(t.snow.album, () => shell.back(), this.count)), this.grid, this.detail);
  }

  first(): HTMLElement | null {
    return this.grid.querySelector('button');
  }

  opened(): void {
    this.count.textContent = `${albumCount(this.shell)}. ${t.snow.albumAbout}`;
    fill(this.grid, ...ALBUM.map((id) => {
      const known = !!this.shell.finds[id];
      return h('button', {
        type: 'button', class: 'album-page', 'data-known': known, 'data-hover': true, 'data-sound': 'none', 'data-id': id,
        'aria-label': known ? t.finds[id].name : t.snow.missing, focus: () => this.show(id), click: () => this.show(id),
      }, findPicture(id), h('i', 'ray'));
    }));
    this.shown = '';
    this.show(ALBUM[0]);
  }

  private show(id: string): void {
    if (id === this.shown) return;
    this.shown = id;
    const times = this.shell.finds[id] ?? 0;
    const picture = findPicture(id);
    this.detail.dataset.known = times ? '1' : '';
    fill(this.detail, picture,
      h('div', null,
        h('h3', null, times ? t.finds[id].name : t.snow.missing, times > 1 && h('small', null, `×${formatInt(times)}`)),
        h('p', null, times ? t.finds[id].about : id === SAOLA_PAGE ? t.snow.missingSaola : t.snow.missingAbout)));
  }

  back(): void {
    this.shell.back();
  }
}
