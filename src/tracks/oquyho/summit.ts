import { Vector3 } from 'three';
import type { Kit } from '../../world/landmarks/kit';
import type { Ground2 } from '../../world/plans/flora';
import { EARTH, facing, FIELD, FLAGS, local, seenGround, stair, terrace, yardAt, type Yard } from './ground';

/** The ranger house and the stalls beside the grid; the stele and the lookout beyond the notch. */

export const RANGER = { x: 42, z: 60, y: 233.6, bearing: 252 };
/** The verge with the three stalls, still shut or just lighting their charcoal at this hour. */
export const STALLS = { s: -25.5, d: -13.4, halfW: 17, halfD: 4.2 };
export const STELE = { x: -313, z: -1063, y: 343.2, s: 1512 };
export const LOOKOUT = { x: -250, z: -1121, y: 359.4 };
export const LOOKOUT_PATH: readonly Ground2[] = [[-283, -1071], [-279.5, -1081], [-269, -1088.5], [-266.5, -1099], [-257.5, -1106.5], [-254.6, -1116.8]];

const p = new Vector3();

export function placeRanger(kit: Kit): void {
  const { site, near, path } = kit;
  const { x, z, y, bearing } = RANGER;
  const yard = yardAt(site, x, z, 6, 4.6, facing(bearing), y);
  const area = kit.area([new Vector3(x, yard.y + 5, z), new Vector3(x - 5, yard.y + 4, z)]);
  const at = (a: number, b: number, up = 0): [number, number, number] => {
    const [px, pz] = local(yard, a, b);
    return [px, yard.y + up, pz];
  };
  const put = (name: string, a: number, b: number, turn = 0): number => near.place(name, site.free(...at(a, b), yard.turn + turn), { area });
  near.place('ranger', site.free(...at(0, -1.1), yard.turn), { area, detail: 0.9 });
  put('flagpole', 4.7, 3.4);
  put('motorbike_a', -3.6, 3.1, 1.25);
  put('fire_dial', 1.6, 4.35);
  put('firewood', -5.1, 1.2, Math.PI / 2);
  put('bench', -1.5, 2.3);

  const out = kit.shape();
  terrace(out, site, yard, { top: { ...EARTH, moss: 0.3 }, open: [-0.9, 0.9] });
  // Stone steps from the road up to the yard.
  const gate = local(yard, 0, yard.halfD + 0.2);
  const r = path.nearest(gate[0], gate[1], 60);
  if (r) {
    path.toWorld(r.s, site.edge(r.s, 1) + path.wallHeight(r.s, 'right') * 0.1 + 0.4, p);
    stair(out, site, [[p.x, p.z], gate], { width: 1.5, ground: seenGround(site) });
  }
  kit.raise('ranger:yard', out, { area });
}

export function placeStalls(kit: Kit): void {
  const { site, near, path } = kit;
  const area = kit.areaAt(STALLS.s);
  path.toWorld(STALLS.s, STALLS.d, p);
  const heading = site.heading(STALLS.s);
  // The front looks across the road: to the right of the driver.
  const yard: Yard = { x: p.x, z: p.z, halfW: STALLS.halfW, halfD: STALLS.halfD, turn: Math.atan2(Math.cos(heading), -Math.sin(heading)), y: 0 };
  // Level with the road at its lower end, whatever the slope does behind it: walls carry it.
  path.toWorld(STALLS.s - 12, -site.edge(STALLS.s, -1), p);
  yard.y = p.y - 0.05;
  // `a` runs along the front, towards the grid on its negative side.
  const put = (name: string, a: number, b: number, turn = 0, o: { detail?: number; scale?: number } = {}): number => {
    const [x, z] = local(yard, a, b);
    return near.place(name, site.free(x, yard.y, z, yard.turn + turn, o.scale), { area, detail: o.detail });
  };
  const near3 = { detail: 0.8 };
  // Seen from the grid the last one is shut, the middle one boils water, the first one has its charcoal burning.
  put('stall_grill', stationOffset(yard, kit, -12), 0.4, 0.06, near3);
  put('stall_tea', stationOffset(yard, kit, -24), 0.2, -0.05, near3);
  put('stall_shut', stationOffset(yard, kit, -36), 0.5, 0.03, near3);
  const a = (s: number): number => stationOffset(yard, kit, s);
  put('chairs_table', a(-17.6), 1.9, 0.5);
  put('motorbike_c', a(-29.6), 1.4, 1.2);
  put('motorbike_e', a(-30.6), 1.2, 1.05);
  put('firewood', a(-41), -1.8, 0.1);
  const out = kit.shape();
  terrace(out, site, yard, { top: { ...EARTH, tint: [0.36, 0.33, 0.3] }, wall: { ...FIELD, moss: 0.6 } });
  // A few flagstones in front of the counters, sunk into the mud.
  let n = 0;
  for (const s of [-12, -24]) {
    for (let i = -3; i <= 3; i++) {
      const w = 0.42 + 0.13 * Math.sin(n * 7.3);
      const c = a(s) + i * 0.98 + 0.12 * Math.sin(n * 3.1);
      const b = 2.35 + 0.22 * Math.sin(n * 5.7);
      const h = yard.y + 0.035 + 0.012 * Math.sin(n * 2.3);
      const q = (da: number, db: number): [number, number, number] => {
        const [x, z] = local(yard, c + da * w, b + db * 0.36);
        return [x, h, z];
      };
      out.quad(q(-1, 1), q(0.9, 1.1), q(1, -0.9), q(-0.95, -1), FLAGS);
      n++;
    }
  }
  kit.raise('stalls:verge', out, { area });
}

function stationOffset(yard: Yard, kit: Kit, s: number): number {
  kit.path.toWorld(s, STALLS.d, p);
  return (p.x - yard.x) * Math.cos(yard.turn) - (p.z - yard.z) * Math.sin(yard.turn);
}

export function placeStele(kit: Kit): void {
  const { site, near, path } = kit;
  const r = path.nearest(STELE.x, STELE.z, 60);
  if (!r) return;
  const heading = site.heading(r.s);
  const turn = Math.atan2(Math.cos(heading), -Math.sin(heading));
  // Its plinth goes deep: it stands on the highest ground it covers, on the crest of the bank.
  let y = -Infinity;
  for (const a of [-1.4, 0, 1.4]) for (const b of [-0.5, 0.6]) y = Math.max(y, site.ground(r.s + a, r.d + b));
  if (!site.landed) y = STELE.y;
  // Turned a little towards the notch: the text is read from there.
  near.place('stele', site.free(STELE.x, y - 0.05, STELE.z, turn + 0.3), { area: kit.areaAt(r.s), detail: 0.6, fade: 1 });
}

export function placeLookout(kit: Kit): void {
  const { site, near } = kit;
  const { x, z, y } = LOOKOUT;
  // It looks over the bowl to the sun, along bearing 118.
  const yard = yardAt(site, x, z, 2.9, 2.9, facing(118), y);
  const area = kit.area([new Vector3(x, yard.y + 4, z), new Vector3(x + 3, yard.y + 2, z)]);
  near.place('pavilion', site.free(x, yard.y, z, yard.turn), { area, detail: 0.9, fade: 1 });
  for (const [a, b, turn, scale] of [[4.6, 3.4, 0.35, 1], [-4.8, 2.2, 0.5, 0.92], [4.2, -4.4, 0.42, 1.06]] as const) {
    const [mx, mz] = local(yard, a, b);
    // Flags stream with the wind, to the east-south-east.
    near.place('wind_mast', site.onLand(mx, mz, facing(114) - Math.PI / 2 + turn - 0.4, 0.2, { designed: y - 0.2, scale }), { area, fade: 1 });
  }
  const out = kit.shape();
  terrace(out, site, yard, { top: FLAGS, wall: { ...FIELD, moss: 0.2 }, open: [-2.9, 2.9], rim: 0.1 });
  stair(out, site, LOOKOUT_PATH, { width: 1.3, ground: seenGround(site) });
  kit.raise('lookout:path', out, { area });
}

