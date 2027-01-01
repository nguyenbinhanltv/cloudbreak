import { t } from '../i18n';
import { secondsToNewSnow } from '../racing/SnowHunt';
import { button } from './controls';
import type { Shell } from './screen';

/** What it says: whoever has buried something wants to know how it went. */
const message = (shell: Shell): string => (shell.gifts && !shell.gifts.open() ? t.snow.gifts.remind : t.snow.remind.message);

/** Leaves the word for tomorrow. It takes the place of the one that was left before. */
export function leaveWord(shell: Shell): Promise<boolean> {
  return shell.remind!(t.modes.snow.name, message(shell), secondsToNewSnow(new Date())).then((comes) => (shell.reminded = comes));
}

/** Where the place can send a message: a word when there is new snow. It comes once, and only when it was asked for. Null when it is on its way already. */
export function reminderButton(shell: Shell, then: (button: HTMLButtonElement) => void = () => undefined): HTMLButtonElement | null {
  if (!shell.remind || shell.reminded) return null;
  const text = t.snow.remind;
  const ask = button(text.ask, () => {
    ask.disabled = true;
    void leaveWord(shell).then((comes) => {
      ask.textContent = comes ? text.comes : text.blocked;
      then(ask);
    });
  });
  return ask;
}
