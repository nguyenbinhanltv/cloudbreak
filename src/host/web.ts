import type { Host } from './Host';

/** Phones have a sheet for it, and some computers. */
const sends = (): boolean => {
  try {
    return navigator.canShare?.({ files: [new File([''], 'a.jpg', { type: 'image/jpeg' })] }) ?? false;
  } catch {
    return false;
  }
};

/** A page of its own on the open web: the browser has everything the game needs. */
const host: Host = {
  open: () => Promise.resolve(),
  store: null,
  locate: null,
  board: null,
  remind: null,
  share: sends()
    ? (picture, title, text) => navigator.share({ files: [picture], title, text }).then(() => true, (error: unknown) => (error as Error).name === 'AbortError')
    : null,
  framed: false,
  watch: () => undefined,
  buzz: () => undefined,
  note: () => undefined,
};

export default host;
