import { valueNoise } from './noise';

/** The plain strip of rough rock that the road mesh lays behind a rock cut. The modelled faces keep in front of it. */
export const CUT_ROWS = 7;

/** Height above the road edge at a share `t` of the way up a cut `h` metres high. */
export const cutHeight = (t: number, h: number): number => -0.15 + t * (h + 0.15);

/** How far the strip lies behind the barrier line there. */
export function cutDepth(s: number, t: number, h: number, side: -1 | 1): number {
  const y = cutHeight(t, h);
  const big = valueNoise(s * 0.11 + side * 31, y * 0.16 + 4);
  const mid = valueNoise(s * 0.43 + 9, y * 0.5 + side * 17);
  const small = valueNoise(s * 1.3 + 3, y * 1.5);
  const ledge = Math.pow(Math.abs(Math.sin((y + big * 2.4) * 1.35)), 6) * 0.35;
  return 0.04 + t * h * 0.16 + (big * 1.15 + mid * 0.55 + small * 0.16 + ledge) * Math.min(1, t * 2.2);
}
