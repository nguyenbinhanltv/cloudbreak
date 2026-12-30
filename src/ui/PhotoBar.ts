import { t } from '../i18n';
import { button } from './controls';
import { h } from './dom';
import { keyName } from './keys';
import { play } from './motion';
import type { Screen, Shell } from './screen';

/** Photo mode: only a bar along the bottom. All other keys and every drag go to the photo camera. */
export class PhotoScreen implements Screen {
  readonly el: HTMLElement;
  readonly sharesKeys = true;
  private readonly shoot: HTMLButtonElement;
  private readonly flash = h('div', 'photo-flash');

  constructor(private readonly shell: Shell) {
    const keys = (names: readonly string[], text: string): HTMLElement => h('span', null, ...names.map((name) => h('kbd', null, name)), text);
    // Enter and Escape, A and B stand on the buttons: with a gamepad there is no way to move from one to the other.
    const label = (text: string, key: string, pad: string): HTMLElement => h('span', 'photo-label', text, h('kbd', { class: 'only-keys', 'aria-hidden': 'true' }, key), h('kbd', { class: 'only-pad', 'aria-hidden': 'true' }, pad));
    this.shoot = button(label(t.photo.shoot, 'Enter', 'A'), () => {
      shell.actions.capturePhoto();
      play(this.flash, [{ opacity: 0.85 }, { opacity: 0 }], 420);
    }, { kind: 'primary' });
    this.el = h('section', { class: 'page page-photo', 'aria-label': t.common.photo }, this.flash,
      h('div', 'photo-bar',
        h('p', 'photo-help only-keys',
          keys(['←', '↑', '↓', '→'], t.photo.orDrag), keys([keyName('Z'), keyName('X')], t.photo.orScroll),
          keys(['W', 'A', 'S', 'D'].map(keyName), t.photo.pan), keys(['Q', 'E'].map(keyName), t.photo.lens)),
        h('p', 'photo-help only-pad',
          keys([t.keys.leftStick], t.photo.orbit), keys(['LT', 'RT'], t.photo.zoom), keys([t.keys.rightStick], t.photo.pan), keys(['LB', 'RB'], t.photo.lens)),
        h('p', 'photo-help only-touch', h('span', null, t.photo.drag), h('span', null, t.photo.pinch), h('span', null, t.photo.twoFingers)),
        this.shoot, button(label(t.photo.leave, 'Esc', 'B'), () => this.back(), { sound: 'back' })));
  }

  first(): HTMLElement | null {
    return this.shoot;
  }

  opened(): void {
    this.shell.actions.photoMode(true);
  }

  closed(): void {
    this.shell.actions.photoMode(false);
  }

  back(): void {
    this.shell.back();
  }

  /** The start button and P go back to the pause page, where they continue the race. */
  start(): void {
    this.back();
  }
}
