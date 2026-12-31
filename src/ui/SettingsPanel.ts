import host from 'virtual:host';
import licences from '../../THIRD-PARTY-LICENSES.txt?url';
import type { Settings } from '../core/types';
import { language, LANGUAGES, t } from '../i18n';
import { ChoiceRow, heading, RadioGroup, SliderRow } from './controls';
import { h } from './dom';
import { motion } from './motion';
import type { Screen, Shell } from './screen';
import { FEATURE_FLAGS } from '../features/flags';
import { bindings, lineHelps, onOff, qualities } from './text';

const percent = (v: number): string => `${Math.round(v * 100)}%`;

interface Tab {
  label: string;
  body: HTMLElement;
}

/** Every change is applied at once; there is nothing to confirm. */
export class SettingsScreen implements Screen {
  readonly el: HTMLElement;
  private readonly tabs: readonly Tab[];
  private readonly group: RadioGroup;
  private readonly panel = h('div', { class: 'rows', role: 'tabpanel' });
  private readonly refresh: (() => void)[] = [];
  private index = 0;
  /** Tab to show at the next opening. */
  private entry = 0;

  constructor(private readonly shell: Shell) {
    this.tabs = [
      { label: t.settings.picture, body: this.picture() },
      { label: t.settings.sound, body: this.sound() },
      { label: t.settings.camera, body: this.camera() },
      { label: t.settings.driving, body: this.driving() },
      { label: t.settings.keys, body: keyHelp() },
    ];
    const buttons = this.tabs.map((tab) => h('button', { type: 'button', class: 'tab', 'data-sound': 'none' }, tab.label));
    const bar = h('div', { class: 'tabs', 'aria-label': t.settings.groups }, ...buttons);
    this.group = new RadioGroup(bar, buttons, 0, (i) => this.show(i), false, 'tab');
    this.el = h('section', { class: 'page', 'aria-label': t.common.settings },
      h('div', 'column', heading(t.common.settings, () => shell.back()), bar, this.panel));
    this.show(0);
  }

  first(): HTMLElement | null {
    return this.group.current ?? null;
  }

  opened(): void {
    for (const sync of this.refresh) sync();
    this.group.set(this.entry);
    this.show(this.entry);
    this.entry = 0;
  }

  back(): void {
    this.shell.back();
  }

  tab(step: 1 | -1): void {
    const next = (this.index + step + this.tabs.length) % this.tabs.length;
    this.group.set(next);
    this.show(next);
    this.group.current?.focus({ preventScroll: true });
  }

  /** The next opening starts on the list of keys. */
  startWithKeys(): void {
    this.entry = this.tabs.length - 1;
  }

  private show(index: number): void {
    this.index = index;
    this.panel.replaceChildren(this.tabs[index].body);
    this.panel.setAttribute('aria-label', this.tabs[index].label);
  }

  private choice<T>(label: string, options: readonly { value: T; label: string }[], get: (s: Settings) => T, set: (s: Settings, v: T) => void, note?: string): HTMLElement {
    const { settings } = this.shell;
    const row = new ChoiceRow<T>({
      label, options, value: get(settings), note,
      change: (value) => {
        set(settings, value);
        this.shell.applySettings();
      },
    });
    this.refresh.push(() => row.set(get(settings)));
    return row.el;
  }

  private slider(label: string, min: number, max: number, get: (s: Settings) => number, set: (s: Settings, v: number) => void, mark?: number): HTMLElement {
    const { settings } = this.shell;
    const row = new SliderRow({
      label, min, max, step: 0.05, value: get(settings), format: percent, mark,
      change: (value) => {
        set(settings, Math.round(value * 100) / 100);
        this.shell.applySettings();
      },
    });
    this.refresh.push(() => row.set(get(settings)));
    return row.el;
  }

  private picture(): HTMLElement {
    const names = LANGUAGES.map((l) => ({ ...l, lang: l.value }));
    const languages = new ChoiceRow({ label: t.language, options: names, value: language, change: (value) => this.shell.setLanguage(value) });
    languages.el.dataset.language = '1';
    return h('div', 'rows', languages.el,
      this.choice(t.settings.quality, qualities(), (s) => s.quality, (s, v) => (s.quality = v),
        t.settings.qualityNote),
      this.choice(t.settings.calm, onOff(), (s) => s.reducedMotion ?? motion.reduced, (s, v) => (s.reducedMotion = v),
        t.settings.calmNote),
      this.licences(),
    );
  }

  private licences(): HTMLElement {
    const link = h('a', { href: licences, target: '_blank', rel: 'noopener' }, t.settings.licences);
    const el = h('div', 'licences', link);
    // A frame does not open other pages: there the text unfolds below.
    if (host.framed) {
      link.addEventListener('click', (event) => {
        event.preventDefault();
        const open = el.querySelector('pre');
        if (open) open.remove();
        else void fetch(licences).then((r) => r.text()).then((text) => el.append(h('pre', { tabindex: 0 }, text))).catch(() => undefined);
      });
    }
    return el;
  }

  private sound(): HTMLElement {
    return h('div', 'rows',
      this.slider(t.settings.master, 0, 1, (s) => s.volume.master, (s, v) => (s.volume.master = v)),
      this.slider(t.settings.engine, 0, 1, (s) => s.volume.engine, (s, v) => (s.volume.engine = v)),
      this.slider(t.settings.effects, 0, 1, (s) => s.volume.effects, (s, v) => (s.volume.effects = v)),
      this.slider(t.settings.ambience, 0, 1, (s) => s.volume.ambience, (s, v) => (s.volume.ambience = v)),
    );
  }

  private camera(): HTMLElement {
    return h('div', 'rows',
      this.slider(t.settings.distance, 0.7, 1.5, (s) => s.camera.distance, (s, v) => (s.camera.distance = v), 1),
      this.slider(t.settings.height, 0.7, 1.5, (s) => s.camera.height, (s, v) => (s.camera.height = v), 1),
      this.slider(t.settings.fov, 0.8, 1.25, (s) => s.camera.fov, (s, v) => (s.camera.fov = v), 1),
      this.slider(t.settings.shake, 0, 1, (s) => s.camera.shake, (s, v) => (s.camera.shake = v)),
    );
  }

  private driving(): HTMLElement {
    return h('div', 'rows',
      this.choice(t.settings.autoGas, onOff(), () => this.shell.autoAccelerates(), (_, v) => this.shell.setAutoAccelerate(v)),
      this.choice(t.settings.lessons, onOff(), (s) => s.lessons, (s, v) => (s.lessons = v), t.settings.lessonsNote),
      FEATURE_FLAGS.F03_RACING_LINE && this.choice(t.settings.racingLine, lineHelps(), (s) => s.racingLine, (s, v) => (s.racingLine = v), t.settings.racingLineNote),
      FEATURE_FLAGS.F09_TELEMETRY && this.choice(t.settings.telemetry, onOff(), (s) => s.telemetry, (s, v) => (s.telemetry = v), t.settings.telemetryNote),
      FEATURE_FLAGS.F10_FEEDBACK && this.choice(t.settings.vibration, onOff(), (s) => s.vibration, (s, v) => (s.vibration = v), t.settings.vibrationNote),
      this.slider(t.settings.steerAssist, 0, 1, (s) => s.controls.steerAssist, (s, v) => (s.controls.steerAssist = v)),
      this.choice<boolean | null>(t.settings.touch, [{ value: null, label: t.common.auto }, { value: true, label: t.settings.touchAlways }, { value: false, label: t.settings.touchNever }],
        (s) => s.controls.touch, (s, v) => (s.controls.touch = v)),
      this.slider(t.settings.touchOpacity, 0.2, 1, (s) => s.controls.touchOpacity, (s, v) => (s.controls.touchOpacity = v)),
    );
  }
}

function keyHelp(): HTMLElement {
  return h('table', 'keys',
    h('thead', null, h('tr', null, h('th', { scope: 'col' }, t.keys.action), h('th', { scope: 'col' }, t.keys.keyboard), h('th', { scope: 'col' }, t.keys.pad))),
    h('tbody', null, ...bindings().map((b) => h('tr', null,
      h('th', { scope: 'row' }, b.action),
      h('td', null, ...b.keys.map((k) => h('kbd', null, k))),
      h('td', null, b.pad ? h('kbd', null, b.pad) : null)))),
  );
}
