import { Matrix4, Vector3 } from 'three';
import type { Kit } from '../../world/landmarks/kit';
import { lane } from '../../world/landmarks/shapes';
import type { Ground2 } from '../../world/plans/flora';
import { CONCRETE, EARTH, highest, layFloor, local, RUBBLE, steppedDrain, type Floor } from './ground';
import { DOWNHILL, facing, FAR_ROAD, HALL, HAMLETS, OLD_LINE, RIVER_BRIDGE, STATION, TERRACE, TOWER, VALVES, VIADUCT, YARD } from './layout';

/** The buildings of the power station, the remains of the rack railway and what else stands away from the road. */
export function placeSites(kit: Kit): void {
  viaduct(kit);
  valveHouse(kit);
  powerStation(kit);
  oldStation(kit);
  terrace(kit);
  drains(kit);
  hamlets(kit);
  farRoad(kit);
}

const crown = (at: Ground2, y: number): Vector3 => new Vector3(at[0], y, at[1]);

function viaduct(kit: Kit): void {
  const { near, site } = kit;
  const { piers, abutment, tunnel, bearing } = VIADUCT;
  const area = kit.area([...piers.map((p) => crown(p.at, p.foot + 14)), crown(abutment.at, 214), crown(tunnel.at, 197)]);
  piers.forEach(({ at: [x, z], foot }, i) => {
    near.place(`pier_${i + 1}`, site.free(x, foot, z, facing(bearing + 180)), { area, detail: 1.3 });
  });
  near.place('abutment', site.free(abutment.at[0], abutment.foot, abutment.at[1], facing(bearing)), { area, detail: 1.3 });
  near.place('tunnel', site.free(tunnel.at[0], tunnel.y, tunnel.at[1], facing(bearing + 180)), { area, detail: 1.3 });
}

function valveHouse(kit: Kit): void {
  const { at: [x, z], y } = VALVES;
  kit.near.place('valve_house', kit.site.free(x, y, z, DOWNHILL), { area: kit.area([crown(VALVES.at, y + 9)]), detail: 1.2 });
}

function powerStation(kit: Kit): void {
  const { near, site } = kit;
  const [hx, hz] = HALL.at;
  const area = kit.area([crown(HALL.at, 36), crown(HALL.at, 26), crown(YARD.at, 27)]);
  near.place('machine_hall', site.free(hx, HALL.y, hz, DOWNHILL), { area, detail: 1.2 });
  const [bx, bz] = local({ at: HALL.at, turn: DOWNHILL }, 0, 9.4);
  near.place('tailrace', site.free(bx, HALL.y, bz, DOWNHILL), { area });

  // Switchyard: gravel behind a fence, six gantries in two rows, three transformers, breakers, a hut.
  const floor: Floor = { at: YARD.at, halfW: YARD.halfW, halfD: YARD.halfD, turn: YARD.turn, y: YARD.y };
  floor.y = highest(kit, floor) + 0.02;
  const out = kit.shape();
  layFloor(kit, out, floor, null, CONCRETE);
  kit.raise('ngoanmuc:switchyard', out, { area });
  const put = (model: string, a: number, b: number, turn = 0, scale = 1): Matrix4 => {
    const [x, z] = local(floor, a, b);
    const m = site.free(x, floor.y, z, floor.turn + turn, scale);
    near.place(model, m, { area });
    return m;
  };
  const rows: Matrix4[][] = [-8, 9].map((b) => [-17, -2, 13].map((a) => put('yard_gantry', a, b)));
  for (const a of [-17, -2, 13]) {
    put('breakers', a, 1.5);
    put('transformer', a, -14.5, Math.PI);
  }
  put('yard_hut', 24, 13, -Math.PI / 2);
  const wires: readonly (readonly [number, number, number])[] = [[-3.6, 10.1, 0], [0, 10.1, 0], [3.6, 10.1, 0]];
  const point = (m: Matrix4, w: readonly [number, number, number], z: number): Vector3 => new Vector3(w[0], w[1], z).applyMatrix4(m);
  rows[0].forEach((back, i) => {
    for (const w of wires) {
      kit.cables.add(point(back, w, 2), point(rows[1][i], w, -2), 0.5, 0.03);
      // Up to the wall of the hall, down to the transformers.
      kit.cables.add(point(back, w, -2), new Vector3(w[0] * 0.3, 5.1, 0).applyMatrix4(put0(floor, YARD.turn, [-17, -2, 13][i], -14.5, site)), 0.4, 0.03);
    }
  });
  // Out to the first pylon of the line across the plain.
  const pylon = kit.library.get('pylon')?.extras.wires as readonly (readonly [number, number, number])[] | undefined;
  if (pylon && site.landed) {
    const [px, pz] = [-850, 625];
    const turn = Math.atan2(-(-560 + 850), -(715 - 625));
    const m = site.free(px, site.land(px, pz) + 0.25, pz, turn);
    [rows[1][0], rows[1][1], rows[1][2]].forEach((g, i) => wires.slice(0, 2).forEach((w, k) => {
      const to = pylon[Math.min(pylon.length - 1, i * 2 + k)];
      kit.cables.add(point(g, w, 2), new Vector3(...to).applyMatrix4(m), 1.4, 0.035);
    }));
  }
  const fence = (a0: number, b0: number, a1: number, b1: number): void => {
    const n = Math.round(Math.hypot(a1 - a0, b1 - b0) / 6);
    const turn = Math.atan2(-(b1 - b0), a1 - a0);
    for (let i = 0; i < n; i++) put('yard_fence', a0 + ((a1 - a0) * (i + 0.5)) / n, b0 + ((b1 - b0) * (i + 0.5)) / n, turn);
  };
  const [w, d] = [YARD.halfW, YARD.halfD];
  fence(-w, d, w, d);
  fence(w, -d, -w, -d);
  fence(w, d, w, -d);
  fence(-w, -d, -w, d - 12);
}

function put0(floor: Floor, turn: number, a: number, b: number, site: Kit['site']): Matrix4 {
  const [x, z] = local(floor, a, b);
  return site.free(x, floor.y, z, turn);
}

function oldStation(kit: Kit): void {
  const { near, site } = kit;
  const area = kit.area([crown(STATION.at, 28), crown(TOWER, 26)]);
  const turn = facing(STATION.bearing);
  const y = Math.max(highest(kit, { at: STATION.at, halfW: 13, halfD: 5, turn, y: STATION.y }) - 0.25, STATION.y - 0.3);
  near.place('station', site.free(STATION.at[0], y, STATION.at[1], turn), { area, detail: 1.2 });
  near.place('tower_foot', site.onLand(TOWER[0], TOWER[1], turn + 0.1, 2.4, { designed: 20 }), { area });

  // Bed of the old line: a low bank with stone edges, its ballast grown over.
  const out = kit.shape();
  const HALF = 2.1;
  const top = OLD_LINE.map(([x, z, y0]) => Math.max(y0, site.land(x, z, y0 - 0.8) + 0.5));
  for (let i = 0; i + 1 < OLD_LINE.length; i++) {
    const [ax, az] = OLD_LINE[i];
    const [bx, bz] = OLD_LINE[i + 1];
    const long = Math.hypot(bx - ax, bz - az);
    const [nx, nz] = [-(bz - az) / long, (bx - ax) / long];
    const n = Math.round(long / 5);
    const at = (t: number, v: number, h: number): readonly [number, number, number] => [ax + (bx - ax) * t + nx * v, h, az + (bz - az) * t + nz * v];
    for (let k = 0; k < n; k++) {
      const [t0, t1] = [k / n, (k + 1) / n];
      const lift = (t: number): number => {
        const [x, , z] = at(t, 0, 0);
        return Math.max(top[i] + (top[i + 1] - top[i]) * t, site.land(x, z, 0) + 0.3);
      };
      const [y0, y1] = [lift(t0), lift(t1)];
      out.quad(at(t0, HALF, y0), at(t1, HALF, y1), at(t1, -HALF, y1), at(t0, -HALF, y0), EARTH);
      for (const s of [1, -1]) {
        const low = (t: number): number => {
          const [x, , z] = at(t, s * (HALF + 0.5), 0);
          return Math.min(site.land(x, z, 18), lift(t)) - 0.5;
        };
        const [a, b] = s > 0 ? [t0, t1] : [t1, t0];
        const [ya, yb] = s > 0 ? [y0, y1] : [y1, y0];
        out.quad(at(a, s * (HALF + 0.35), low(a)), at(b, s * (HALF + 0.35), low(b)), at(b, s * HALF, yb + 0.12), at(a, s * HALF, ya + 0.12), RUBBLE, [0.6, 0.6, 1, 1]);
        out.quad(at(a, s * HALF, ya + 0.12), at(b, s * HALF, yb + 0.12), at(b, s * (HALF - 0.45), yb + 0.12), at(a, s * (HALF - 0.45), ya + 0.12), RUBBLE);
      }
    }
  }
  kit.raise('ngoanmuc:old-line', out, { area });
}

/** Terrace Bellevue in the first hairpin: a floor of old concrete, a stall with coconuts, two tables, a bench, nothing higher than 3 m. */
function terrace(kit: Kit): void {
  const { near, path, site, library } = kit;
  const spot = path.nearest(TERRACE[0], TERRACE[1], 60);
  // Its front looks to the road, its back over the bowl.
  const turn = spot ? site.heading(spot.s) + (spot.d > 0 ? -Math.PI / 2 : Math.PI / 2) : 0;
  const floor: Floor = { at: TERRACE, halfW: 7.4, halfD: 5.6, turn, y: 232.4 };
  floor.y = highest(kit, floor) + 0.06;
  const area = kit.area([crown(TERRACE, floor.y + 3)]);
  const out = kit.shape();
  layFloor(kit, out, floor, CONCRETE, RUBBLE, [0, 0.62, 0.62, 0.62]);
  kit.raise('ngoanmuc:terrace', out, { area });
  const put = (model: string, a: number, b: number, t = 0, scale = 1): void => {
    const [x, z] = local(floor, a, b);
    near.place(model, site.free(x, floor.y, z, floor.turn + t, scale), { area });
  };
  put(library.variant('stall_tarp', { board: 'coconut' }), -3.6, -2.2, 0.12);
  put('chairs_table', 1.4, -1.4, 0.5);
  put('chairs_table', 4.6, 0.9, 1.9);
  put('bench', 2.4, -4.6, Math.PI);
  put('motorbike_c', -5.8, 2.9, 1.2);
  put('motorbike_a', 5.7, -2.8, -0.7);
}

/** Heads of the culverts below the road, stepped drains above it. */
function drains(kit: Kit): void {
  const { near, path, site } = kit;
  // The old stone arch, from which the thread of water falls into the ravine.
  const area = kit.areaAt(310);
  const arch: Ground2 = [-280, -128];
  const lip = site.land(-283, -112, 266);
  near.place('culvert_arch', site.free(arch[0], Math.max(site.land(...arch, 274), lip + 5), arch[1], Math.atan2(-9, 28)), { area });
  const p = { x: 0, y: 0, z: 0 };
  for (const [s, side, model, high, scale] of [[697, -1, 'culvert_box', 2, 0.75], [1247, 1, 'culvert_box', 2, 1], [2557, -1, 'culvert_wide', 2.4, 0.85], [3059, 1, 'culvert_wide', 2.4, 0.85], [3440, 1, 'culvert_wide', 2.4, 1]] as const) {
    path.toWorld(s, 0, p);
    const road = p.y;
    const edge = site.edge(s, side);
    // As far out as the bank needs to fall below the head.
    let out = 2.4;
    while (out < 13 && site.ground(s, side * (edge + out)) > road - high * scale - 0.9) out += 0.4;
    const d = side * (edge + out);
    // The bank behind it has to reach its crown: where the land lies too flat for that, it stands half silted up.
    const lift = Math.max(-0.65 * high * scale, Math.min(-0.15, site.ground(s, side * (edge + out - 1.4)) + 0.2 - high * scale - site.ground(s, d)));
    near.place(model, site.beside(s, d, { turn: (side * Math.PI) / 2, lift, scale }), { area: kit.areaAt(s) });
  }
  const chutes = kit.shape();
  for (const [s, side] of [[645, 1], [1770, 1], [1215, -1], [2110, -1]] as const) steppedDrain(kit, chutes, s, side);
  kit.raise('ngoanmuc:chutes', chutes, { area: kit.open });
}

function hamlets(kit: Kit): void {
  if (!kit.site.landed) return;
  for (const { at: [x, z], model, turn } of HAMLETS) kit.far.place(model, kit.site.onLand(x, z, turn, 26, { lift: 0.4 }), { area: kit.open, detail: 0.7 });
}

/** The highway goes on over the plain: a pale lane from farm to farm and the bridge over the river, seen from every level above. */
function farRoad(kit: Kit): void {
  const { site, far } = kit;
  if (!site.landed) return;
  const { at: [bx, bz], along: [dx, dz], half } = RIVER_BRIDGE;
  const ends = [-1, 1].map((k) => site.land(bx + dx * k * (half + 9), bz + dz * k * (half + 9)));
  far.place('river_bridge', site.free(bx, Math.max(...ends) + 0.7, bz, Math.atan2(dx, dz)), { area: kit.open });
  const out = kit.shape();
  for (const line of FAR_ROAD) lane(out, site, line, 7.4, { surface: 'concrete', tint: [0.66, 0.58, 0.47] }, { step: 14, lift: 0.32 });
  kit.raise('ngoanmuc:far-road', out, { area: kit.open });
}
