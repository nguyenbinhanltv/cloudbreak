import type { RaceSnapshot } from '../core/types';
import { t } from '../i18n';
import { fill, h, svg } from './dom';
import { HEAPS, HOOF } from './findIcons';
import { formatDistance, formatTime } from './format';
import type { Screen, Shell } from './screen';
import { taskList } from './TaskList';
import { MODES } from './text';

interface Entry {
  label: string;
  class?: string;
  sound?: 'back' | 'start';
  go(button: HTMLButtonElement): void;
}

export class PauseScreen implements Screen {
  readonly el: HTMLElement;
  private readonly status = h('p', 'pause-status');
  /** Snow mode: what the day asks for, and what to look out for. */
  private readonly snow = h('aside', 'pause-snow');
  private readonly buttons: HTMLButtonElement[];
  private readonly leave: HTMLButtonElement;
  private asked = false;

  constructor(private readonly shell: Shell, showKeys: () => void) {
    const { actions } = shell;
    const entries: Entry[] = [
      { label: t.pause.resume, sound: 'back', go: () => actions.resume() },
      { label: t.pause.restart, sound: 'start', go: () => actions.restart() },
      { label: t.pause.settings, go: () => shell.open('settings') },
      { label: t.pause.keys, class: 'not-touch', go: showKeys },
      { label: t.pause.photo, go: () => shell.open('photo') },
      { label: t.pause.quit, go: () => this.quit() },
    ];
    this.buttons = entries.map((entry) => {
      const text = h('span', null, h('span', 'menu-label', entry.label), h('i', 'ray'));
      const button: HTMLButtonElement = h('button', {
        type: 'button', class: `menu-item ${entry.class ?? ''}`, 'data-hover': true, 'data-sound': entry.sound ?? 'select', click: () => entry.go(button),
      }, text);
      return button;
    });
    this.leave = this.buttons[this.buttons.length - 1];
    this.leave.addEventListener('blur', () => this.ask(false));
    this.el = h('section', { class: 'page page-pause', 'aria-label': t.common.paused },
      h('header', 'pause-head', h('h2', null, t.common.paused), this.status),
      h('nav', { class: 'menu', 'aria-label': t.common.paused }, ...this.buttons), this.snow);
  }

  describe(s: RaceSnapshot | null): void {
    if (!s) return;
    const parts = s.mode === 'free' ? [] : [formatTime(s.time, 2)];
    if (!MODES[s.mode].solo) parts.unshift(t.race.place(s.position, s.racers.length));
    // Kilometres are rounded up, as on the race display.
    const left = Math.max(0, s.length - s.distance);
    parts.push(t.pause.toGo(formatDistance(left >= 1000 ? Math.ceil(left / 100) * 100 : left)));
    this.status.replaceChildren(...parts.map((p) => h('span', null, p)));
    this.tellSnow();
  }

  private tellSnow(): void {
    const hunt = this.shell.huntNow();
    this.snow.hidden = !hunt;
    if (!hunt) return;
    const { lessons, tasksRow } = t.snow;
    const { day, run } = hunt;
    fill(this.snow,
      day && h('div', 'pause-tasks', h('h3', null, tasksRow), taskList(this.shell.logOfDay(day), undefined, run)),
      h('ul', 'pause-key',
        h('li', null, svg(HEAPS.gift), lessons.gift),
        h('li', null, svg(HOOF), lessons.trail),
        h('li', null, h('b', null, '×2'), lessons.double),
        h('li', null, svg(HEAPS.rock), lessons.rock),
        h('li', null, svg(HEAPS.ice), lessons.ice)));
  }

  first(): HTMLElement | null {
    return this.buttons[0];
  }

  opened(): void {
    this.ask(false);
  }

  back(): void {
    this.shell.actions.uiSound('back');
    this.shell.actions.resume();
  }

  start(): void {
    this.back();
  }

  /** Leaving throws the race away, so the same line asks once more. */
  private quit(): void {
    if (this.asked) this.shell.actions.quitToMenu();
    else this.ask(true);
  }

  private ask(on: boolean): void {
    this.asked = on;
    this.leave.querySelector('.menu-label')!.textContent = on ? t.pause.quitAsk : t.pause.quit;
  }
}
