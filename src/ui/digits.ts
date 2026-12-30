import { h } from './dom';

const GLYPHS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
const BLANK = 10;

/**
 * A number made of fixed text nodes. Changing it writes only the digits that differ, from a constant table,
 * so a running clock costs no strings and no garbage.
 */
export class Digits {
  readonly el: HTMLElement;
  private readonly cells: Text[] = [];
  /** The printed signs, each with the index of the digit in front of it. */
  private readonly signs: { cell: Text; after: number; mark: string; on: boolean }[] = [];
  private readonly shown: Uint8Array;
  private value = -1;

  /**
   * Every "0" in the pattern is a digit, anything else is printed as it is. Leading digits beyond `least` stay blank, and
   * with them the sign that follows them: "0,000" shows 940 and 1,862.
   */
  constructor(pattern: string, private readonly least = 1, className = '') {
    this.el = h('span', `digits ${className}`.trim());
    for (const char of pattern) {
      const cell = document.createTextNode('');
      if (char === '0') this.cells.push(cell);
      else this.signs.push({ cell, after: this.cells.length - 1, mark: char, on: false });
      this.el.appendChild(cell);
    }
    this.shown = new Uint8Array(this.cells.length).fill(BLANK);
  }

  /** Changes the printed sign between the digits: decimal and thousands marks differ between languages. */
  setSign(text: string): void {
    for (const sign of this.signs) {
      sign.mark = text;
      if (sign.on) sign.cell.data = text;
    }
  }

  set(value: number): void {
    if (value === this.value) return;
    this.value = value;
    let rest = value;
    for (let i = this.cells.length - 1, place = 1; i >= 0; i--, place++) {
      const digit = rest > 0 || place <= this.least ? rest % 10 : BLANK;
      rest = Math.floor(rest / 10);
      if (this.shown[i] === digit) continue;
      this.shown[i] = digit;
      this.cells[i].data = digit === BLANK ? '' : GLYPHS[digit];
    }
    for (let i = 0; i < this.signs.length; i++) {
      const sign = this.signs[i];
      const on = this.shown[sign.after] !== BLANK;
      if (on === sign.on) continue;
      sign.on = on;
      sign.cell.data = on ? sign.mark : '';
    }
  }
}
