import type { Host, Touch } from './Host';

/** Phones have a sheet for it, and some computers. */
const sends = (): boolean => {
  try {
    return navigator.canShare?.({ files: [new File([''], 'a.jpg', { type: 'image/jpeg' })] }) ?? false;
  } catch {
    return false;
  }
};

/** Name of what a link carries. */
const DUEL = 'duel';

const linkTo = (home: string, code: string): string => `${home}?${DUEL}=${code}`;

/** Takes it out of the address: after a new start the player is just playing, and an address that is copied is the plain one. */
function arrival(): string | null {
  const address = new URL(location.href);
  const code = address.searchParams.get(DUEL);
  if (code === null) return null;
  address.searchParams.delete(DUEL);
  history.replaceState(history.state, '', address);
  return code;
}

/** The browsers inside of chat programs often have only the old way. */
async function copy(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    const field = document.createElement('textarea');
    field.value = text;
    field.style.cssText = 'position:fixed;top:0;opacity:0';
    const before = document.activeElement as HTMLElement | null;
    document.body.append(field);
    field.select();
    const done = document.execCommand('copy');
    field.remove();
    before?.focus({ preventScroll: true });
    if (!done) throw error;
  }
}

/** Milliseconds of shaking, and of rest between. */
const KNOCKS: Record<Touch, number | number[]> = { light: 14, medium: 34, heavy: 75, success: [18, 60, 30] };

/** Phones with Android. A computer would say yes and do nothing; before the first tap a browser says no and complains. */
function shake(pattern: number | number[]): void {
  if (matchMedia('(pointer: coarse)').matches && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(pattern);
}

/** On a page where the browser itself has everything the game needs. `home`: the address people open the game with. */
export const onPage = (home: () => string): Host => ({
  open: () => Promise.resolve(),
  get home() {
    return home();
  },
  store: null,
  locate: null,
  board: null,
  gifts: null,
  remind: null,
  share: sends()
    // Inside of the text: next to a file many programs drop an address of its own.
    ? (picture, title, text, code) => navigator.share({ files: [picture], title, text: code ? `${text} ${linkTo(home(), code)}` : text }).then(() => true, (error: unknown) => (error as Error).name === 'AbortError')
    : null,
  invitation: () => Promise.resolve(arrival()),
  async invite(code, title, text) {
    const url = linkTo(home(), code);
    try {
      // The sheet of a phone is what people send things with; on a computer a link is pasted.
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ url })) {
        await navigator.share({ title, text, url });
        return 'sent';
      }
      await copy(`${text} ${url}`);
      return 'copied';
    } catch (error) {
      return (error as Error).name === 'AbortError' ? 'sent' : 'failed';
    }
  },
  first: 'quick',
  framed: false,
  watch: () => undefined,
  buzz: (touch) => shake(KNOCKS[touch]),
  hush: () => shake(0),
  note: () => undefined,
  step: () => undefined,
  like: null,
});
