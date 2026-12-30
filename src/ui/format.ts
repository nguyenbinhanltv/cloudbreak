import { numberMarks } from '../i18n';

/** Number and time formatting in the style of the language. Lap times keep the racing form 1:18.902 everywhere. */
const MINUS = '\u2212';

/** 78.902 -> "1:18.902". Rounds first, so 59.9996 becomes 1:00.000 and never 0:60.000. */
export function formatTime(seconds: number | null | undefined, decimals = 3): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return decimals === 3 ? '-:--.---' : '-:--.--';
  const unit = 10 ** decimals;
  const total = Math.round(Math.max(0, seconds) * unit);
  const minutes = Math.floor(total / (60 * unit));
  const rest = total - minutes * 60 * unit;
  const whole = String(Math.floor(rest / unit)).padStart(2, '0');
  return decimals > 0 ? `${minutes}:${whole}.${String(rest % unit).padStart(decimals, '0')}` : `${minutes}:${whole}`;
}

/** Signed difference with a real minus sign: "−0.384", "+1.200". */
export function formatDelta(seconds: number, decimals = 2): string {
  const text = Math.abs(seconds).toFixed(decimals);
  const zero = Number(text) === 0;
  return `${zero ? '\u00b1' : seconds < 0 ? MINUS : '+'}${text}`;
}

/** 12480 -> "12,480", in Vietnamese "12.480". */
export function formatInt(value: number): string {
  const digits = String(Math.round(Math.abs(value)));
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, numberMarks().group);
  return value <= -0.5 ? MINUS + grouped : grouped;
}

/** 1.84 -> "1.8", in Vietnamese "1,8". */
export function formatDecimal(value: number, decimals = 1): string {
  return value.toFixed(decimals).replace('.', numberMarks().decimal).replace('-', MINUS);
}

/** 3600 -> "3.6 km", 840 -> "840 m". */
export function formatDistance(metres: number): string {
  return metres >= 1000 ? `${formatDecimal(metres / 1000)} km` : `${formatInt(metres)} m`;
}

/** Clock reading as one integer, mmsscc, cut to hundredths like a stopwatch. Feeds `Digits` without making a string. */
export function clockValue(seconds: number): number {
  const total = Math.floor(Math.max(0, seconds) * 100 + 1e-6);
  const minutes = Math.min(99, Math.floor(total / 6000));
  return minutes * 10000 + (total % 6000);
}

/** "ĐÈO CAO" -> "Đèo Cao". Mixed-case names and abbreviations such as "GT" stay as they are. */
export function titleCase(name: string): string {
  if (name !== name.toLocaleUpperCase('vi')) return name;
  // Taken apart, "Ắ" is an A with two marks, so one test finds every vowel.
  return name.replace(/[^\s-]+/g, (word) => (/[aeiouy]/i.test(word.normalize('NFD')) ? word[0] + word.slice(1).toLocaleLowerCase('vi') : word));
}
