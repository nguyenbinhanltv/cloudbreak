/** Computes the one-shot sounds away from the main thread, so that the menu never stutters. */
import { buildSound, type SoundName } from '../dsp/oneshots';

declare function postMessage(message: unknown, transfer: Transferable[]): void;

addEventListener('message', (event: MessageEvent<{ names: SoundName[]; fs: number }>) => {
  for (const name of event.data.names) {
    const channels = buildSound(name, event.data.fs);
    postMessage({ name, channels }, channels.map((c) => c.buffer));
  }
});
