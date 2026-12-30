import type { Host } from './Host';

/** A page of its own on the open web: the browser has everything the game needs. */
const host: Host = {
  open: () => Promise.resolve(),
  store: null,
  locate: null,
  board: null,
  remind: null,
  framed: false,
  watch: () => undefined,
  buzz: () => undefined,
  note: () => undefined,
};

export default host;
