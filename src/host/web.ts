import { FEATURE_FLAGS } from '../features/flags';
import type { Host, Touch } from './Host';

/** Milliseconds for which a phone shakes. */
const BUZZ: Record<Touch, number> = { light: 15, medium: 30, heavy: 60, success: 40 };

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

const linkTo = (code: string): string => `${location.origin}${location.pathname}?${DUEL}=${code}`;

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

/** A page of its own on the open web: the browser has everything the game needs. */
const host: Host = {
  open: () => Promise.resolve(),
  store: null,
  locate: null,
  board: null,
  remind: null,
  share: sends()
    // Inside of the text: next to a file many programs drop an address of its own.
    ? (picture, title, text, code) => navigator.share({ files: [picture], title, text: code ? `${text} ${linkTo(code)}` : text }).then(() => true, (error: unknown) => (error as Error).name === 'AbortError')
    : null,
  invitation: () => Promise.resolve(arrival()),
  async invite(code, title, text) {
    const url = linkTo(code);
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
  // Android only: other phones have no such thing, and a computer does not answer.
  buzz: (touch) => {
    if (FEATURE_FLAGS.F10_FEEDBACK && matchMedia('(pointer: coarse)').matches) navigator.vibrate?.(BUZZ[touch]);
  },
  note: () => undefined,
};

export default host;
