import { changeOf } from '../features/dynamic-weather/changes';
import { h } from './dom';

/**
 * One picture of each road, 16:9, taken from its own opening shot in the running game. The file is named after the track,
 * and with the weather behind it (`oquyho-snow-night`) where that turns the road into another place. One that changes during
 * the race is known by how it begins.
 */
const FILES = import.meta.glob<string>('./stills/*.webp', { eager: true, query: '?url', import: 'default' });

/** Address of the picture of a track, in this weather if it has one of its own. Null for a track without any. */
export const stillOf = (trackId: string, weatherId = ''): string | null =>
  FILES[`./stills/${trackId}-${changeOf(weatherId)?.from ?? weatherId}.webp`] ?? FILES[`./stills/${trackId}.webp`] ?? null;

/** The picture behind a page. A new one fades in over the old one. */
export class Still {
  readonly el = h('div', { class: 'still', 'aria-hidden': 'true' });
  private shown: string | null = null;

  show(trackId: string, weatherId?: string): void {
    const src = stillOf(trackId, weatherId);
    if (src === this.shown) return;
    this.shown = src;
    const before = [...this.el.children];
    if (!src) return before.forEach((old) => old.remove());
    const picture = h('img', { alt: '', decoding: 'async', draggable: 'false' });
    // Whoever hurries through the list leaves unfinished pictures behind: the newest one clears them all away.
    const clear = (): void => before.forEach((old) => old.remove());
    picture.addEventListener('load', () => (picture.dataset.on = '1'), { once: true });
    picture.addEventListener('transitionend', clear, { once: true });
    // Better no picture than the one of another road.
    picture.addEventListener('error', clear, { once: true });
    picture.src = src;
    this.el.append(picture);
  }

  /** The next show() starts from an empty ground, without a glimpse of the last place. */
  clear(): void {
    this.shown = null;
    this.el.replaceChildren();
  }
}
