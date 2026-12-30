import type { Rgb } from '../plans/road';

/** Writes a number of a plan into shader source, always as a float. */
export function num(value: number): string {
  const text = String(Number(value.toFixed(5)));
  return /[.e]/.test(text) ? text : `${text}.0`;
}

export const vec3 = (c: Rgb): string => `vec3(${num(c[0])}, ${num(c[1])}, ${num(c[2])})`;
