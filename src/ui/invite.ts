import type { HuntResults, RaceResults } from '../core/types';
import { t } from '../i18n';
import { writeDuel } from '../racing/duel';
import { button } from './controls';
import { formatInt } from './format';
import type { Shell } from './screen';

/** What this snow alone has brought: the gifts of other players lie on nobody else's road. */
export const ownPoints = (hunt: HuntResults): number => hunt.points - hunt.giftBonus;

/** This snow and these points, for the link that a friend gets. Null where there is nothing to beat. */
export const duelOf = ({ config }: RaceResults, hunt: HuntResults): string | null =>
  ownPoints(hunt) > 0 ? writeDuel(config.daily ? { day: config.daily } : { draw: config.draw!, kind: hunt.kind }, ownPoints(hunt), hunt.marks) : null;

/** Hands the player that link, and says on the button what has become of it. */
export function inviteButton(shell: Shell, code: string, points: number, label: string = t.snow.duel.send, kind: 'primary' | 'plain' = 'plain'): HTMLButtonElement {
  const text = t.snow.duel;
  const send = button(label, () => void shell.invite(code, t.modes.snow.name, text.message(formatInt(points))).then((how) => {
    send.textContent = how === 'copied' ? text.copied : how === 'failed' ? text.failed : label;
  }), { kind });
  return send;
}
