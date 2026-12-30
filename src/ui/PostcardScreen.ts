import { t } from '../i18n';
import { TRACKS } from '../config/GameConfig';
import { button, heading } from './controls';
import { fill, h } from './dom';
import { formatInt, titleCase } from './format';
import { drawPostcard, wordsOf } from './postcard';
import type { Screen, Shell } from './screen';

/** The best moment of a run as a card: to look at, to keep, and to send to somebody. */
export class PostcardScreen implements Screen {
  readonly el: HTMLElement;
  private readonly picture = h('img', { class: 'postcard', alt: '', draggable: 'false' });
  private readonly note = h('p', { class: 'postcard-note', 'aria-live': 'polite' });
  private readonly actions = h('div', 'actions');
  private file: File | null = null;

  constructor(private readonly shell: Shell) {
    this.el = h('section', { class: 'page page-postcard', 'aria-label': t.snow.card.title }, h('div', 'album-head', heading(t.snow.card.title, () => shell.back())), this.picture, this.note, this.actions);
  }

  first(): HTMLElement | null {
    return this.actions.querySelector('button');
  }

  opened(): void {
    const { shell } = this;
    const { card, hunt } = shell.card!;
    const text = t.snow.card;
    this.note.textContent = '';
    this.file = null;
    this.picture.alt = wordsOf(card, hunt);
    const save = button(text.save, () => {
      if (!this.file) return;
      h('a', { href: this.picture.src, download: this.file.name }).click();
      save.textContent = text.saved;
    }, { kind: 'primary' });
    const { share } = shell;
    const send = share && button(text.share, () => {
      if (this.file) void share(this.file, t.brand.name, text.message(formatInt(hunt.points))).then((opened) => (this.note.textContent = opened ? '' : text.hold));
    }, { kind: shell.saves ? 'plain' : 'primary' });
    fill(this.actions, shell.saves && save, send);
    void this.draw();
  }

  private async draw(): Promise<void> {
    const { card, hunt } = this.shell.card!;
    // Where the game stands in the frame of somebody else, its own address has no place on the card.
    const sheet = await drawPostcard(card, hunt, titleCase(TRACKS.find((track) => track.id === 'oquyho')!.name), this.shell.saves ? location.host : null);
    const blob = await new Promise<Blob | null>((done) => sheet.toBlob(done, 'image/jpeg', 0.9));
    if (!blob) return;
    URL.revokeObjectURL(this.picture.src);
    this.file = new File([blob], `cloudbreak-${hunt.today?.day ?? hunt.kind}-${card.moment}.jpg`, { type: 'image/jpeg' });
    this.picture.src = URL.createObjectURL(blob);
  }

  back(): void {
    this.shell.back();
  }
}
