import { language, LANGUAGES, t, type Language } from '../i18n';
import { h, svg, uid, type Child } from './dom';
import { ICONS } from './icons';
import type { Direction } from './nav';

type Sound = 'select' | 'back' | 'start' | 'none';

/** A push button. `sound` is read by the manager's click listener. */
export function button(label: Child, click: () => void, o: { kind?: 'primary' | 'plain'; sound?: Sound } = {}): HTMLButtonElement {
  return h('button', { type: 'button', class: `btn ${o.kind ?? 'plain'}`, 'data-hover': true, 'data-sound': o.sound ?? 'select', click }, label);
}

/** Page title with the arrow that leads back. */
export function heading(title: string, back: () => void, detail: Child = null): HTMLElement {
  return h('header', 'heading',
    h('button', { type: 'button', class: 'heading-back', 'aria-label': t.common.back, 'data-sound': 'back', 'data-hover': true, click: back }, svg(ICONS.back)),
    h('div', 'heading-text', h('h2', null, title), detail),
  );
}

/** Keeps one of several buttons checked: arrows move inside the group, up and down leave it (or the other way round). */
export class RadioGroup {
  private index: number;
  /** How a screen reader learns which one it is. */
  private readonly state: 'aria-checked' | 'aria-selected';

  constructor(
    el: HTMLElement,
    readonly buttons: readonly HTMLButtonElement[],
    index: number,
    private readonly change: (index: number) => void,
    vertical = false,
    kind: 'radio' | 'tab' = 'radio',
  ) {
    this.index = index;
    this.state = kind === 'tab' ? 'aria-selected' : 'aria-checked';
    el.setAttribute('role', kind === 'tab' ? 'tablist' : 'radiogroup');
    buttons.forEach((b, i) => {
      b.setAttribute('role', kind);
      b.addEventListener('click', () => this.choose(i));
    });
    this.mark();
    const [less, more] = vertical ? ['up', 'down'] : ['left', 'right'];
    el.addEventListener('navmove', (event) => {
      const dir = (event as CustomEvent<Direction>).detail;
      if (dir !== less && dir !== more) return;
      const next = this.index + (dir === more ? 1 : -1);
      if (!buttons[next] || buttons[next].hidden) {
        // A row swallows the arrow at its ends; a column lets the focus go on.
        if (!vertical) event.preventDefault();
        return;
      }
      event.preventDefault();
      this.choose(next);
      buttons[next].focus({ preventScroll: true });
      buttons[next].scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  }

  get current(): HTMLButtonElement | undefined {
    return this.buttons[this.index];
  }

  /** Shows a value without reporting it. */
  set(index: number): void {
    this.index = index;
    this.mark();
  }

  private choose(index: number): void {
    if (index === this.index) return;
    this.set(index);
    this.change(index);
  }

  private mark(): void {
    this.buttons.forEach((b, i) => {
      b.setAttribute(this.state, String(i === this.index));
      b.tabIndex = i === this.index ? 0 : -1;
    });
  }
}

/** One choice of a row. `data-label` lets the style sheet keep the width of the bold, chosen state free, so that no neighbour moves. */
export function optionButton(label: string, lang?: string): HTMLButtonElement {
  return h('button', { type: 'button', class: 'option', lang, 'data-label': label, 'data-sound': 'none' }, label);
}

/** Every language by its own name, for the corner of the main menu. The manager finds it again by `data-language`. */
export function languageSwitch(change: (language: Language) => void): HTMLElement {
  const buttons = LANGUAGES.map((l) => optionButton(l.label, l.value));
  const el = h('div', { class: 'languages', 'data-language': '1', 'aria-label': t.language }, ...buttons);
  new RadioGroup(el, buttons, LANGUAGES.findIndex((l) => l.value === language), (i) => change(LANGUAGES[i].value));
  return el;
}

/** A labelled row with every option in view. */
export class ChoiceRow<T> {
  readonly el: HTMLElement;
  private readonly group: RadioGroup;
  private readonly buttons: readonly HTMLButtonElement[];
  private readonly note: HTMLElement | null;

  constructor(private readonly o: { label: string; options: readonly { value: T; label: string; lang?: string }[]; value: T; change(value: T): void; note?: string }) {
    const id = uid('row');
    const buttons = (this.buttons = o.options.map((option) => optionButton(option.label, option.lang)));
    const list = h('div', { class: 'options', 'aria-labelledby': id }, ...buttons);
    this.note = o.note === undefined ? null : h('p', 'row-note', o.note);
    this.el = h('div', 'row', h('span', { class: 'row-label', id }, o.label), list, this.note);
    this.group = new RadioGroup(list, buttons, this.indexOf(o.value), (i) => o.change(o.options[i].value));
  }

  private indexOf(value: T): number {
    return Math.max(0, this.o.options.findIndex((option) => option.value === value));
  }

  get focusTarget(): HTMLElement | undefined {
    return this.group.current;
  }

  set(value: T): void {
    this.group.set(this.indexOf(value));
  }

  /** Leaves out the choices that do not exist at the moment. They have to be the last ones. */
  offer(there: (value: T) => boolean): void {
    this.buttons.forEach((b, i) => (b.hidden = !there(this.o.options[i].value)));
  }

  setNote(text: string): void {
    if (this.note) this.note.textContent = text;
  }

  set hidden(value: boolean) {
    this.el.hidden = value;
  }
}

/** A labelled slider on a native range input. `mark` draws a notch at the neutral value. */
export class SliderRow {
  readonly el: HTMLElement;
  readonly input: HTMLInputElement;
  private readonly output: HTMLOutputElement;

  constructor(private readonly o: { label: string; min: number; max: number; step: number; value: number; format(value: number): string; change(value: number): void; mark?: number }) {
    const id = uid('range');
    this.input = h('input', { type: 'range', id, min: o.min, max: o.max, step: o.step });
    this.output = h('output', { for: id });
    if (o.mark !== undefined) {
      this.input.classList.add('marked');
      this.input.style.setProperty('--mark', String((o.mark - o.min) / (o.max - o.min)));
    }
    this.el = h('div', 'row row-slider', h('label', { class: 'row-label', for: id }, o.label), this.output, this.input);
    this.input.addEventListener('input', () => {
      this.show();
      o.change(this.input.valueAsNumber);
    });
    this.input.addEventListener('navmove', (event) => {
      const dir = (event as CustomEvent<Direction>).detail;
      if (dir !== 'left' && dir !== 'right') return;
      event.preventDefault();
      if (dir === 'left') this.input.stepDown();
      else this.input.stepUp();
      this.input.dispatchEvent(new Event('input', { bubbles: true }));
      this.input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    this.set(o.value);
  }

  set(value: number): void {
    this.input.valueAsNumber = value;
    this.show();
  }

  /** Other ends than those it was built with. */
  setRange(min: number, max: number): void {
    this.o.min = min;
    this.o.max = max;
    this.input.min = String(min);
    this.input.max = String(max);
    this.show();
  }

  private show(): void {
    const value = this.input.valueAsNumber;
    const text = this.o.format(value);
    this.output.textContent = text;
    this.input.setAttribute('aria-valuetext', text);
    this.input.style.setProperty('--fill', `${((value - this.o.min) / (this.o.max - this.o.min)) * 100}%`);
  }
}

/** Five short strokes, the first ones lit. */
export function strokes(value: number, of = 5): HTMLElement {
  return h('span', { class: 'strokes', 'aria-hidden': 'true' }, ...Array.from({ length: of }, (_, i) => h('i', i < value ? 'on' : null)));
}
