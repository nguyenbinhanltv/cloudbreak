/**
 * Who builds a road shares one thread with the picture. On the loading screen nothing else counts, so the work only stops
 * often enough for the bar to move. Behind the menu it gets a few milliseconds of every picture, and nobody notices.
 */

/** Milliseconds of work in one go. */
const HURRY = 14;
const QUIET = 7;

let quiet = false;
/** When the work that is under way began. */
let began = -Infinity;

/** `true`: behind the menu. */
export function setQuiet(on: boolean): void {
  quiet = on;
}

export const isQuiet = (): boolean => quiet;

/** Resolves in a new task, without the 4 ms minimum of nested timers, so that the page can draw and react. */
export function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(0);
  });
}

/** Resolves when the page has drawn once more. After the picture, not before it: what is left of its time belongs to the work. */
export async function nextPicture(): Promise<void> {
  await new Promise((resolve) => requestAnimationFrame(resolve));
  await nextTask();
}

/** True when it is time to let the page draw. */
export const spent = (): boolean => performance.now() - began > (quiet ? QUIET : HURRY);

/** Lets the page draw, when it is time to. */
export async function breathe(): Promise<void> {
  if (!spent()) return;
  await (quiet ? nextPicture() : nextTask());
  began = performance.now();
}

/** A long calculation that can stop at every `yield`. */
export type Steps<T> = Generator<void, T>;

/** To the end without a stop. */
export function atOnce<T>(steps: Steps<T>): T {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}

/** To the end with a pause whenever it is time for one. */
export async function inSteps<T>(steps: Steps<T>): Promise<T> {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
    if (spent()) await breathe();
  }
}
