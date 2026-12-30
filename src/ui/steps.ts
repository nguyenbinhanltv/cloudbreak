/** Ready-made style strings, so that per-frame transforms never build one. */
const build = (count: number, make: (u: number) => string): readonly string[] => Array.from({ length: count + 1 }, (_, i) => make(i / count));

const SHIFT = build(800, (u) => `translateX(${(u * 100).toFixed(3)}%)`);
const REVEAL = build(800, (u) => `translateX(${((u - 1) * 100).toFixed(3)}%)`);
const TURN = build(90, (u) => `rotate(${(-u * 90).toFixed(0)}deg)`);

const clampIndex = (u: number, last: number): number => (u <= 0 || !(u > 0) ? 0 : u >= 1 ? last : Math.round(u * last));

/** Moves an element by 0..1 of its own width. */
export const shift = (u: number): string => SHIFT[clampIndex(u, 800)];
/** Slides a full-width bar in from the left until 0..1 of it shows. */
export const reveal = (u: number): string => REVEAL[clampIndex(u, 800)];
/** Turns by 0..90 degrees, counter-clockwise. */
export const turn = (degrees: number): string => TURN[clampIndex(degrees / 90, 90)];

/** Writes a table string only when it differs from the last one written. */
export class StyleSlot {
  private last = '';
  constructor(private readonly style: CSSStyleDeclaration) {}
  transform(value: string): void {
    if (value === this.last) return;
    this.last = value;
    this.style.transform = value;
  }
}
