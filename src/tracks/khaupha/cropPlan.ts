import { BUND } from './terraceData';
import { terraceGround } from './terraceGround';
import { Crops, type BundLine } from './crops';
import type { Ground2 } from './cropFields';
import { cropFields } from './terraceFields';
import { stairRows } from './terraces';
import { cropWind } from './terraceShader';

/** Grass stands on bunds up to this many metres from the road. */
const GRASSY = 34;

/** The crowns of the bunds beside the near fields, for the grass that grows on them. Ready once the terrain is prepared. */
export function bundLines(reach = GRASSY): BundLine[] {
  const { map } = terraceGround;
  if (!map) return [];
  const { left, right, first, px, pz, y, off } = map;
  const out: BundLine[] = [];
  for (let l = 0; l < left.length; l++) {
    const [a, b] = [left[l], right[l]];
    if (Math.min(a ? off[a] : 9999, b ? off[b] : 9999) > reach) continue;
    const line: Ground2[] = [];
    for (let i = first[l]; i < first[l + 1]; i++) line.push([px[i], pz[i]]);
    if (line.length > 1) out.push({ line, y: Math.max(a ? y[a] : -1e9, b ? y[b] : -1e9) + BUND.height - 0.03 });
  }
  return out;
}

/** For the `extras` of the track: rice, stubble, sheaves and green bunds of all fields near the road. */
export const createCrops = (): Crops => new Crops({ fields: () => cropFields(), bunds: () => bundLines(), rows: () => stairRows, wind: cropWind });
