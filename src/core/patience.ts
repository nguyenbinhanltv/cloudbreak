/**
 * Waits for something the browser fetches without a time limit of its own: code, a font. On a connection that has gone
 * dead such a promise stays open for ever. Rejects after `seconds`, or within one once `left` says that nobody waits any
 * more. What arrives later is not lost: the browser has it when it is asked for the next time.
 */
export function within<T>(seconds: number, work: Promise<T>, left = (): boolean => false): Promise<T> {
  return new Promise((resolve, reject) => {
    let passed = 0;
    const clock = setInterval(() => {
      if (++passed < seconds && !left()) return;
      clearInterval(clock);
      reject(new Error('no answer'));
    }, 1000);
    work.then(resolve, reject).finally(() => clearInterval(clock));
  });
}
