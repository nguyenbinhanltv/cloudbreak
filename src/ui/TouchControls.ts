import type { RawInput } from '../core/types';
import { t } from '../i18n';
import { h, svg } from './dom';
import { ICONS } from './icons';

type Control = 'left' | 'right' | 'brake' | 'drift' | 'boost' | 'gas';
const CONTROLS: readonly Control[] = ['left', 'right', 'brake', 'drift', 'boost', 'gas'];

interface Pad {
  el: HTMLElement;
  fingers: number;
  x: number;
  y: number;
  radius: number;
}

/**
 * On-screen controls for two thumbs. Each half of the screen is one surface that captures its fingers and decides by
 * position, not by which element was hit: thumbs may land beside a button, rest, and slide from one to the next.
 */
export class TouchControls {
  readonly el: HTMLElement;
  readonly input: RawInput & { active: boolean } = {
    active: false, throttle: 0, brake: 0, steer: 0, analogSteer: false, drift: false, nitro: false,
  };
  private readonly steer: HTMLElement;
  private readonly pedals: HTMLElement;
  private readonly pads: Record<Control, Pad>;
  /** What each finger holds; null while it rests between the buttons. */
  private readonly fingers = new Map<number, Control | null>();
  private readonly words = { brake: document.createTextNode(''), drift: document.createTextNode(''), boost: document.createTextNode(''), gas: document.createTextNode('') };
  private readonly pauseButton: HTMLElement;
  private lastSteer: Control = 'left';
  private auto = true;

  constructor(pause: () => void) {
    const make = (cls: string, ...content: Node[]): Pad => ({ el: h('div', `pad ${cls}`, ...content), fingers: 0, x: 0, y: 0, radius: 1 });
    this.pads = {
      left: make('pad-left', svg(ICONS.left)),
      right: make('pad-right', svg(ICONS.right)),
      brake: make('pad-brake', this.words.brake),
      drift: make('pad-drift', this.words.drift),
      boost: make('pad-boost', h('span', null, this.words.boost, h('span', 'pad-steps', h('i'), h('i'), h('i')))),
      gas: make('pad-gas', this.words.gas),
    };
    const { left, right, brake, drift, boost, gas } = this.pads;
    this.steer = h('div', 'touch-steer', left.el, right.el);
    this.pedals = h('div', 'touch-pedals', brake.el, drift.el, boost.el, gas.el);
    this.listen(this.steer, ['left', 'right']);
    this.listen(this.pedals, ['brake', 'drift', 'boost', 'gas']);
    this.pauseButton = h('button', { type: 'button', class: 'touch-pause' }, svg(ICONS.pause));
    // At once, and not on "click", which a phone only sends for a finger that is alone on the glass.
    this.pauseButton.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      pause();
    });
    this.pauseButton.addEventListener('click', (e) => e.detail === 0 && pause());
    this.el = h('div', { class: 'touch', role: 'group', contextmenu: (e: Event) => e.preventDefault() },
      this.steer, this.pedals, this.pauseButton);
    window.addEventListener('blur', this.release);
    this.relabel();
  }

  /** Writes the names of the buttons in the current language. */
  relabel(): void {
    for (const control of CONTROLS) this.pads[control].el.setAttribute('aria-label', t.touch[control]);
    for (const [name, text] of Object.entries(this.words)) text.data = t.touch[name as keyof typeof this.words];
    this.pauseButton.setAttribute('aria-label', t.touch.pause);
    this.el.setAttribute('aria-label', t.touch.group);
  }

  /** `auto`: the car accelerates by itself, so there is no throttle button. */
  configure(auto: boolean, opacity: number): void {
    this.auto = auto;
    this.el.dataset.auto = auto ? '1' : '';
    this.el.style.setProperty('--touch-opacity', String(opacity));
    if (this.input.active) this.measure();
    this.write();
  }

  setActive(on: boolean): void {
    this.input.active = on;
    this.el.dataset.on = on ? '1' : '';
    this.release();
    if (on) this.measure();
  }

  /** Shows on the button which level the stored boost would reach. */
  setReady(level: number): void {
    this.pads.boost.el.dataset.ready = String(level);
  }

  /** Reads the button positions once; pointer events then only compare numbers. */
  measure(): void {
    for (const control of CONTROLS) {
      const pad = this.pads[control];
      const box = pad.el.getBoundingClientRect();
      pad.x = box.left + box.width / 2;
      pad.y = box.top + box.height / 2;
      pad.radius = Math.max(1, Math.min(box.width, box.height) / 2);
    }
  }

  readonly release = (): void => {
    this.fingers.clear();
    for (const control of CONTROLS) this.setFingers(this.pads[control], 0);
    this.write();
  };

  private listen(surface: HTMLElement, group: readonly Control[]): void {
    surface.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try {
        surface.setPointerCapture(e.pointerId);
      } catch {
        // The finger is already gone.
      }
      this.assign(e.pointerId, this.at(group, e.clientX, e.clientY, null));
    });
    surface.addEventListener('pointermove', (e) => {
      const held = this.fingers.get(e.pointerId);
      if (held === undefined) return;
      this.assign(e.pointerId, this.at(group, e.clientX, e.clientY, held));
    });
    const up = (e: PointerEvent): void => {
      if (!this.fingers.has(e.pointerId)) return;
      this.assign(e.pointerId, null);
      this.fingers.delete(e.pointerId);
    };
    surface.addEventListener('pointerup', up);
    surface.addEventListener('pointercancel', up);
    surface.addEventListener('lostpointercapture', up);
  }

  /** The control under a finger. Steering has two sides and nothing between; pedals reach well past their edge. */
  private at(group: readonly Control[], x: number, y: number, held: Control | null): Control | null {
    if (group[0] === 'left') {
      const middle = (this.pads.left.x + this.pads.right.x) / 2;
      const margin = held === 'left' ? 7 : held === 'right' ? -7 : 0;
      return x < middle + margin ? 'left' : 'right';
    }
    let best: Control | null = null;
    let score = 1;
    for (const control of group) {
      const pad = this.pads[control];
      if (pad.radius <= 1) continue;
      // A held button lets go later than a new one catches.
      const reach = pad.radius * (control === held ? 2 : 1.45);
      const value = Math.hypot(x - pad.x, y - pad.y) / reach;
      if (value < score) {
        score = value;
        best = control;
      }
    }
    return best;
  }

  private assign(finger: number, control: Control | null): void {
    const before = this.fingers.get(finger) ?? null;
    this.fingers.set(finger, control);
    if (before === control) return;
    if (before) this.setFingers(this.pads[before], this.pads[before].fingers - 1);
    if (control) {
      this.setFingers(this.pads[control], this.pads[control].fingers + 1);
      if (control === 'left' || control === 'right') this.lastSteer = control;
    }
    this.write();
  }

  private setFingers(pad: Pad, count: number): void {
    if ((pad.fingers > 0) !== count > 0) pad.el.dataset.down = count > 0 ? '1' : '';
    pad.fingers = Math.max(0, count);
  }

  private write(): void {
    const { input, pads } = this;
    const left = pads.left.fingers > 0;
    const right = pads.right.fingers > 0;
    input.steer = left && right ? (this.lastSteer === 'left' ? -1 : 1) : left ? -1 : right ? 1 : 0;
    input.brake = pads.brake.fingers > 0 ? 1 : 0;
    input.drift = pads.drift.fingers > 0;
    input.nitro = pads.boost.fingers > 0;
    // One thumb cannot hold the throttle as well: drift and boost bring it along.
    const gas = this.auto || pads.gas.fingers > 0 || input.drift || input.nitro;
    input.throttle = input.active && gas && input.brake === 0 ? 1 : 0;
  }

  dispose(): void {
    window.removeEventListener('blur', this.release);
  }
}
