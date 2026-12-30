import { t } from '../i18n';
import { h } from './dom';

/**
 * The name with a streak of sunlight torn through it. Both names say the same thing, CLOUDBREAK and XÉ MÂY ("tear the
 * clouds"), so the mark is the same in both: a thin rising cut takes a slice out of every letter (a CSS mask), and the
 * light that made it runs on past the last one.
 */
export function wordmark(tag: 'h1' | 'div' = 'div'): HTMLElement {
  const { name } = t.brand;
  return h(tag, { class: 'wordmark', 'aria-label': name }, h('span', { class: 'wordmark-name', 'aria-hidden': 'true' }, name), h('i', 'wordmark-ray'));
}
