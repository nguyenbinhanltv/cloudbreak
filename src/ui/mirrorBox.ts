import { insets } from '../host/insets';

/** Place of the rear-view mirror of the snow mode, in CSS pixels from the upper left corner. The HUD frames it, the renderer fills it. */
export function mirrorBox(width: number, height: number): { x: number; y: number; width: number; height: number } {
  const w = Math.round(Math.min(430, Math.max(190, width * 0.3), height * 0.62));
  const h = Math.round(w / 4.1);
  return { x: Math.round((width - w) / 2), y: insets.top + Math.round(Math.max(10, height * 0.02)), width: w, height: h };
}
