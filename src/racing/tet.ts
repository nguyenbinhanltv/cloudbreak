/** The first day of Tết by the Vietnamese calendar, which now and then is a day before the Chinese one. */
const FIRST = ['2027-02-06', '2028-01-26', '2029-02-13', '2030-02-02'];
/** The week begins while the peach branches are sold beside the roads, and ends with the first days of the year. */
const BEFORE = 4;
const AFTER = 3;

/** Days since the first day of Tết, negative before it; null outside that week. `day` as in `dayOf`. */
export function tetOf(day: string): number | null {
  const n = Date.parse(day) / 864e5;
  for (const first of FIRST) {
    const since = Math.round(n - Date.parse(first) / 864e5);
    if (since >= -BEFORE && since <= AFTER) return since;
  }
  return null;
}
