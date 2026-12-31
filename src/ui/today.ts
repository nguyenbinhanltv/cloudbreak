import { t } from '../i18n';
import { tetOf } from '../racing/tet';

/** What the snow of a day is called: "Today's snow", or by the day of the lunar new year in the week around it. */
export function dayName(day: string): string {
  const since = tetOf(day);
  return since === null ? t.snow.today : t.snow.tet(since);
}
