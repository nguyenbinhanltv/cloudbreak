/**
 * Packs rows of whole numbers that change smoothly into a short text. Every column is predicted from its last values, and what
 * the prediction misses goes through an arithmetic coder that learns, column by column, how large a miss usually is.
 * It runs in one go, without the browser's CompressionStream, so a run can be stored the moment it ends.
 */

/** No text that the browser's atob() reads begins like this: an older version of the game takes it for a damaged recording. */
export const MARK = '2:';

/** Chances are kept in 11 bits, as the coder of LZMA does it, and follow quickly: a run has only about a thousand rows. */
const ONE = 2048;
const SPEED = 4;
const TOP = 2 ** 24;
/** Bits in the largest miss. */
const WIDTH = 24;
/** Chances of one column: the size of a miss after a small, middling or large one, its first bits, its sign. */
const SIZES = 3 * (WIDTH + 1);
const HEADS = (WIDTH + 1) * 4;
const COLUMN = SIZES + HEADS + 3;

/** What both directions share: the chances, and the way through one number. */
abstract class Coder {
  private readonly odds: Uint16Array;
  /** Size of the last miss of each column. */
  private readonly before: Uint8Array;

  constructor(columns: number) {
    this.odds = new Uint16Array(columns * COLUMN).fill(ONE / 2);
    this.before = new Uint8Array(columns);
  }

  /** Writes or reads one bit whose chance to be 0 is `p` of 2048. */
  protected abstract bit(p: number, value: number): number;

  private learn(at: number, value: number): number {
    const p = this.odds[at];
    const got = this.bit(p, value);
    this.odds[at] = got ? p - (p >> SPEED) : p + ((ONE - p) >> SPEED);
    return got;
  }

  /** Writes `value`, or reads one and ignores it. Returns the number that went through. */
  number(column: number, value: number): number {
    const base = column * COLUMN;
    const last = this.before[column];
    const sizes = base + (last < 2 ? 0 : last < 5 ? 1 : 2) * (WIDTH + 1);
    const heads = base + SIZES;
    const wanted = Math.abs(value);
    const most = 32 - Math.clz32(wanted);
    let size = 0;
    while (size < WIDTH && this.learn(sizes + size, size < most ? 1 : 0)) size++;
    this.before[column] = size;
    if (size === 0) return 0;
    let magnitude = 1;
    for (let i = size - 2; i >= 0; i--) {
      const want = (wanted >> i) & 1;
      const place = size - 2 - i;
      // The first two bits after the leading one still have a pattern, the rest is chance.
      const got = place < 2 ? this.learn(heads + size * 4 + (place === 0 ? 0 : 1 + (magnitude & 1)), want) : this.bit(ONE / 2, want);
      magnitude = magnitude * 2 + got;
    }
    return this.learn(heads + HEADS, value < 0 ? 1 : 0) ? -magnitude : magnitude;
  }
}

class Writer extends Coder {
  private bytes = new Uint8Array(4096);
  private length = 0;
  private low = 0;
  private range = 0xffffffff;
  private cache = 0;
  private waiting = 1;

  protected bit(p: number, value: number): number {
    const bound = (this.range >>> 11) * p;
    if (value) {
      this.low += bound;
      this.range -= bound;
    } else this.range = bound;
    while (this.range < TOP) {
      this.range = (this.range * 256) >>> 0;
      this.shift();
    }
    return value;
  }

  private shift(): void {
    if (this.low < 0xff000000 || this.low > 0xffffffff) {
      const carry = this.low > 0xffffffff ? 1 : 0;
      for (; this.waiting > 0; this.waiting--) {
        this.put(this.cache + carry);
        this.cache = 0xff;
      }
      this.cache = Math.floor(this.low / TOP) & 0xff;
    }
    this.waiting++;
    this.low = (this.low % TOP) * 256;
  }

  private put(byte: number): void {
    if (this.length === this.bytes.length) {
      const larger = new Uint8Array(this.length * 2);
      larger.set(this.bytes);
      this.bytes = larger;
    }
    this.bytes[this.length++] = byte;
  }

  finish(): Uint8Array {
    for (let i = 0; i < 5; i++) this.shift();
    return this.bytes.subarray(0, this.length);
  }
}

class Reader extends Coder {
  private at = 0;
  private code = 0;
  private range = 0xffffffff;

  constructor(columns: number, private readonly bytes: Uint8Array) {
    super(columns);
    for (let i = 0; i < 5; i++) this.code = ((this.code % TOP) * 256 + this.next()) >>> 0;
  }

  private next(): number {
    return this.at < this.bytes.length ? this.bytes[this.at++] : 0;
  }

  protected bit(p: number): number {
    const bound = (this.range >>> 11) * p;
    let value = 0;
    if (this.code >= bound) {
      this.code -= bound;
      this.range -= bound;
      value = 1;
    } else this.range = bound;
    while (this.range < TOP) {
      this.range = (this.range * 256) >>> 0;
      this.code = ((this.code % TOP) * 256 + this.next()) >>> 0;
    }
    return value;
  }
}

/** What a column is expected to be next: `order` 0 the same as before, 1 changing as it did last. */
const expected = (rows: Int32Array, columns: number, orders: readonly number[], row: number, column: number): number => {
  const i = row * columns + column;
  if (row === 0) return 0;
  const last = rows[i - columns];
  return row === 1 || orders[column] === 0 ? last : 2 * last - rows[i - 2 * columns];
};

const mix = (sum: number, value: number): number => (Math.imul(sum ^ value, 0x01000193) >>> 0);

/** `rows`: `count` rows of as many numbers as `orders` has, one after the other. Each has to fit into 23 bits. */
export function pack(rows: Int32Array, count: number, orders: readonly number[]): string {
  const columns = orders.length;
  const writer = new Writer(columns + 1);
  let sum = 0x811c9dc5;
  writer.number(columns, count);
  for (let row = 0; row < count; row++) {
    for (let c = 0; c < columns; c++) {
      const value = rows[row * columns + c];
      writer.number(c, value - expected(rows, columns, orders, row, c));
      sum = mix(sum, value);
    }
  }
  writer.number(columns, sum >>> 9);
  const bytes = writer.finish();
  let text = '';
  for (let i = 0; i < bytes.length; i += 4096) text += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return MARK + btoa(text);
}

/** Null when it is damaged or longer than `most` rows. */
export function unpack(text: string, orders: readonly number[], most: number): { rows: Int32Array; count: number } | null {
  if (!text.startsWith(MARK)) return null;
  try {
    const columns = orders.length;
    const reader = new Reader(columns + 1, Uint8Array.from(atob(text.slice(MARK.length)), (ch) => ch.charCodeAt(0)));
    const count = reader.number(columns, 0);
    if (count < 1 || count > most) return null;
    const rows = new Int32Array(count * columns);
    let sum = 0x811c9dc5;
    for (let row = 0; row < count; row++) {
      for (let c = 0; c < columns; c++) {
        const value = reader.number(c, 0) + expected(rows, columns, orders, row, c);
        rows[row * columns + c] = value;
        sum = mix(sum, value);
      }
    }
    return reader.number(columns, 0) === sum >>> 9 ? { rows, count } : null;
  } catch {
    return null;
  }
}
