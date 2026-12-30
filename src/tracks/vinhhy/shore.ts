import { Vector3 } from 'three';
import type { Kit } from '../../world/landmarks/kit';
import { steps, type Point, type Skin } from '../../world/landmarks/shapes';
import { createRandom } from '../../world/road/noise';
import { facing, KIOSK, SHRINE } from './layout';

const LINE: Skin = { surface: 'paint', tint: [0.86, 0.85, 0.8] };
const STEP: Skin = { surface: 'dressed', tint: [1.25, 1.16, 0.98] };
const SIDE: Skin = { surface: 'fieldstone', tint: [1.2, 1.1, 0.92] };
const NORTH_EAST = (Math.PI * 3) / 4;

/** What stands between the road and the sea before the village: the white cove, the goats, the shrine, the mouth of the brook. */
export function placeShore(kit: Kit): void {
  placeCove(kit);
  placeGoats(kit);
  placeShrine(kit);
  placeCulvert(kit);
}

function placeCove(kit: Kit): void {
  const { path, site, near } = kit;
  const random = createRandom(1611);
  const area = kit.areaAt(1700);
  const set = (model: string, x: number, z: number, turn: number, detail = 0.7, lift = -0.05): void => {
    near.place(model, site.free(x, site.land(x, z, 2) + lift, z, turn), { area, detail });
  };
  // Along the foot of the dune, not in line: everybody has his own favourite place.
  const parasols = [[-58, 1352], [-55.5, 1361.5], [-49.5, 1370], [-41, 1379.5], [-30.5, 1386], [-19, 1391]] as const;
  for (const [i, [x, z]] of parasols.entries()) set(i % 2 ? 'parasol_b' : 'parasol_a', x, z, 0.9 + (random() - 0.5) * 1.1);
  for (const [i, [x, z]] of ([[-59.5, 1322], [-57.6, 1325.4], [-60.6, 1328.6], [-55, 1330.5]] as const).entries()) set(['coracle_a', 'coracle_c', 'coracle_b', 'coracle_a'][i], x, z, random() * 6, 0.7, 0.22);
  set('kiosk', KIOSK.x, KIOSK.z, Math.PI, 0.9, -0.1);
  set('ring_post', 14.4, 1424.5, Math.PI + 0.3, 0.9);

  // Nine bays along the inner edge of the car park: short marks in the paint of the road, worn by tyres.
  const out = kit.shape();
  const p = new Vector3();
  const at = (s: number, d: number): Point => {
    path.toWorld(s, d, p);
    return [p.x, p.y + 0.022, p.z];
  };
  for (let i = 0; i <= 9; i++) {
    const s = 1683 + i * 6.1;
    out.quad(at(s + 0.06, -9.3), at(s + 0.06, -7.45), at(s - 0.06, -7.45), at(s - 0.06, -9.3), LINE);
    if (i < 9) for (const [a, b] of [[0.06, 0.9], [5.2, 6.04]] as const) out.quad(at(s + b, -7.57), at(s + b, -7.45), at(s + a, -7.45), at(s + a, -7.57), LINE);
  }
  kit.raise('vinhhy~bays', out, { area });
}

/** Always above a wall or behind a bank, never where they could reach the road. */
function placeGoats(kit: Kit): void {
  const { site, near, path } = kit;
  const random = createRandom(2010);
  const kinds = ['goat_b', 'goat_a', 'goat_c', 'goat_b', 'goat_d', 'goat_a', 'goat_b'];
  for (const [x, z, count, spread] of [[191, 1444, 7, 6.5], [114, 2279, 5, 5], [146, 1026, 4, 6]] as const) {
    const s = path.nearest(x, z, 120)?.s ?? 2000;
    for (let i = 0; i < count; i++) {
      const a = i * 2.4 + random() * 0.8;
      const r = spread * Math.sqrt((i + 0.4) / count);
      const [gx, gz] = [x + Math.cos(a) * r, z + Math.sin(a) * r];
      near.place(kinds[(i + count) % 7], site.free(gx, site.land(gx, gz, 25) - 0.03, gz, random() * 6.28, 0.92 + 0.16 * random()), { area: kit.areaAt(s), detail: 0.9 });
    }
  }
}

function placeShrine(kit: Kit): void {
  const { site, near } = kit;
  const { x, z } = SHRINE;
  const ground = 25.45;
  const area = kit.area([new Vector3(x, ground + 7, z), new Vector3(x, ground + 4, z)], [[2340, 2932]]);
  const y = site.landed ? Math.max(ground - 0.3, site.land(x, z) - 0.1) : ground;
  const sin = Math.sin(NORTH_EAST);
  const cos = Math.cos(NORTH_EAST);
  /** `across` to the right as seen from the front, `out` towards the bay. */
  const at = (across: number, out: number): readonly [number, number] => [x + cos * across + sin * out, z - sin * across + cos * out];
  near.place('sea_shrine', site.free(x, y, z, NORTH_EAST), { area, detail: 1.2 });
  const [ux, uz] = at(0, 5.55);
  near.place('urn', site.free(ux, y + 0.4, uz, NORTH_EAST), { area });
  for (const [across, out] of [[-4.95, 5.6], [4.95, 5.6], [-5.05, -4.6], [5.05, -4.6]] as const) {
    const [fx, fz] = at(across, out);
    near.place('festival', site.free(fx, Math.min(y + 0.4, site.land(fx, fz, ground)), fz, NORTH_EAST + 0.5), { area, detail: 0.9 });
  }
  // The way up from the lane behind the knoll.
  const out = kit.shape();
  steps(out, site, [[-85.4, 2867.4], [-88.5, 2874], [-91.5, 2883], [-97, 2893], [-105, 2901]], 1.7, STEP, STEP, SIDE, () => 24);
  kit.raise('vinhhy~shrinesteps', out, { area });
}

/** Two cells under the road for the one brook with water, their head and the wing walls on the side of the harbour. */
function placeCulvert(kit: Kit): void {
  const { path, site, near } = kit;
  const p = new Vector3();
  path.toWorld(4166, -17.4, p);
  near.place('culvert_head', site.free(p.x, 0.32, p.z, facing(path, 4166, 0)), { area: kit.areaAt(4166), detail: 1 });
  // Upstream only where the bed is open.
  path.toWorld(4167, 14.6, p);
  if (site.landed && site.land(p.x - 6, p.z) < 2.6) near.place('culvert_head', site.free(p.x, 0.5, p.z, facing(path, 4167, Math.PI)), { area: kit.areaAt(4166), detail: 1 });
}
