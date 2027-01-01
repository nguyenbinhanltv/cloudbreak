import { t } from '../i18n';
import { ALBUM } from '../racing/finds';
import { isThing } from '../racing/gifts';
import { button, heading, optionButton, RadioGroup } from './controls';
import { fill, h, svg } from './dom';
import { findPicture, PENNANT } from './findIcons';
import { leaveWord, reminderButton } from './reminder';
import type { Screen, Shell } from './screen';

/** One of the things from the album for whoever comes over the pass next: which one, and where it goes into the snow. */
export class BuryScreen implements Screen {
  readonly el: HTMLElement;
  private readonly about = h('p', 'heading-detail');
  private readonly grid = h('div', { class: 'album', role: 'group', 'aria-label': t.snow.album });
  private readonly detail = h('div', { class: 'album-detail bury-detail', 'aria-live': 'polite', 'data-known': '1' });
  private readonly picture = h('span', 'bury-picture');
  private readonly name = h('h3', null);
  private readonly places: HTMLElement;
  private readonly note = h('p', 'bury-note');
  private readonly go: HTMLButtonElement;
  private thing = '';
  private place = 0;

  constructor(private readonly shell: Shell) {
    const text = t.snow.gifts;
    this.el = h('section', { class: 'page page-bury', 'aria-label': text.bury },
      h('div', 'album-head', heading(text.bury, () => shell.back(), this.about)), this.grid, this.detail);
    const buttons = text.places.map((place) => optionButton(place));
    this.places = h('div', { class: 'options bury-places', 'aria-label': text.where }, ...buttons);
    new RadioGroup(this.places, buttons, this.place, (i) => (this.place = i));
    this.go = button(text.go, () => void this.bury(), { kind: 'primary' });
  }

  first(): HTMLElement | null {
    return this.grid.querySelector<HTMLElement>('[data-chosen]') ?? this.detail.querySelector('button');
  }

  opened(): void {
    const { shell } = this;
    const text = t.snow.gifts;
    this.about.textContent = `${text.about} ${shell.gifts!.asks() ? text.asks : ''}`.trim();
    // What the last run has brought comes first: it is still in the player's mind.
    const own = [...new Set([...shell.found, ...ALBUM])].filter((id) => isThing(id) && shell.finds[id]);
    fill(this.grid, ...own.map((id) => h('button', {
      type: 'button', class: 'album-page', 'data-known': true, 'data-hover': true, 'data-sound': 'none', 'data-id': id, 'aria-label': t.finds[id].name,
      focus: () => this.choose(id), click: () => this.choose(id),
    }, findPicture(id), h('i', 'ray'))));
    this.grid.hidden = false;
    this.el.dataset.done = '';
    this.note.textContent = '';
    this.go.disabled = own.length === 0;
    fill(this.detail, this.picture, h('div', null, this.name, this.places, this.note), this.go);
    this.thing = '';
    if (own.length) this.choose(own[0]);
  }

  private choose(id: string): void {
    if (id === this.thing) return;
    this.thing = id;
    for (const page of this.grid.children as Iterable<HTMLElement>) {
      if (page.dataset.id === id) page.dataset.chosen = '1';
      else delete page.dataset.chosen;
    }
    fill(this.picture, findPicture(id));
    this.name.textContent = t.finds[id].name;
  }

  private async bury(): Promise<void> {
    const { shell, go, thing, place } = this;
    const text = t.snow.gifts;
    go.disabled = true;
    go.textContent = text.wait;
    this.note.textContent = '';
    const done = await shell.gifts!.bury(thing, place);
    go.disabled = false;
    go.textContent = text.go;
    if (!done) {
      this.note.textContent = text.failed;
      if (this.el.contains(document.activeElement) || document.activeElement === document.body) go.focus();
      return;
    }
    shell.actions.uiSound('start');
    // The word for tomorrow was left before there was anything to be curious about.
    if (shell.reminded) void leaveWord(shell);
    this.grid.hidden = true;
    this.el.dataset.done = '1';
    fill(this.picture, svg(PENNANT), findPicture(thing));
    const back = button(t.common.back, () => shell.back(), { sound: 'back' });
    const remind = reminderButton(shell);
    fill(this.detail, this.picture, h('div', null, h('h3', null, text.done), h('p', null, text.doneAbout(text.places[place]))), h('div', 'bury-after', remind, back));
    (remind ?? back).focus();
  }

  back(): void {
    this.shell.back();
  }
}
