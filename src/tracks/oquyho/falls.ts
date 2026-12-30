import { BufferAttribute, Vector3 } from 'three';
import type { Kit } from '../../world/landmarks/kit';
import type { ShapeBuilder } from '../../world/landmarks/shapes';
import type { Ground2 } from '../../world/plans/flora';
import { apron, crossing, facing, FIELD, FLAGS, IN_SPRAY, local, seenGround, stair, terrace, yardAt } from './ground';
import { NORTH, NORTH_UP, SOUTH } from './stairs';

/** Cầu Thác Bạc, the footbridge over the middle ledge with its stairs, the culverts and the baskets of stone at the scars. */

/** The stream of the falls where it passes under the road, from the pool to the cascades (docs/WORLD_OQUYHO.md §2). */
const STREAM: readonly Ground2[] = [[158, -903], [186, -921], [230, -935], [262, -937.6]];
const BRIDGE_S = 2976;

/** Ends of the deck of the footbridge, and its height. */
export const FOOTBRIDGE: readonly [Ground2, Ground2] = [[123.8, -878.6], [132.2, -867.4]];
const DECK = 334;

/** Middle of the slab, over the bed of the stream, and the way across it. */
const SLAB = { x: 152.5, z: -933.4, dx: -0.879, dz: 0.477, y: 285.6 };
/** Where people stop on the way: middle and compass bearing of the view over the falls and the clouds. */
const REST = [{ x: 100.4, z: -894.4, bearing: 118 }, { x: 157.4, z: -845, bearing: 65 }] as const;

/** Streams under the road: station, and the line of the water through it. */
const CULVERTS: readonly { s: number; line: readonly Ground2[] }[] = [
  { s: 690, line: [[-243, -650], [-256, -648], [-274, -627], [-330, -590]] },
  { s: 965, line: [[-418, -822], [-434, -817], [-448, -803], [-485, -758]] },
  { s: 2628, line: [[332, -1212], [368, -1188], [430, -1150]] },
  { s: 3250, line: [[212, -655], [246, -661], [310, -690]] },
  { s: 3800, line: [[370, -146], [418, -155], [480, -180]] },
];

export function placeFalls(kit: Kit): void {
  const masonry = kit.shape();
  bridge(kit, masonry);
  culverts(kit, masonry);
  scars(kit);
  kit.raise('falls:aprons', masonry, { area: kit.areaAt(BRIDGE_S) });
  footbridge(kit);
}

// ---------------------------------------------------------------- the road bridge

interface Face {
  x: number;
  z: number;
  /** Direction the face looks. */
  turn: number;
  y: number;
}

/**
 * Both faces are straight, as masons build them, although the road bends between them. They stand further out than the
 * parapet, where the strip beside the road has reached the land; the ground between is paved and makes a place to stop.
 */
function bridge(kit: Kit, out: ShapeBuilder): void {
  const { site, near } = kit;
  const wide = { area: kit.areaAt(BRIDGE_S), detail: 0.9 };

  // Valley side: as far out as it takes for the land to lie below the bed of the stream.
  const BED = -6.3;
  let d = 11.4;
  for (let q = 10.8; site.landed && q < 16; q += 0.4) {
    d = q;
    const at = crossing(kit, STREAM, -q - 1.2, BRIDGE_S);
    if (at && site.land(at.x, at.z) < edgeHeight(kit, at.s, -1) + BED + 0.7) break;
  }
  const arch = face(kit, crossing(kit, STREAM, -d, BRIDGE_S), -1);
  if (arch) {
    followRoad(kit, 'bridge_arch', arch, -1, 13);
    near.place('bridge_arch', site.free(arch.x, arch.y, arch.z, arch.turn), wide);
    deck(kit, out, arch, -1, 12.7);
    for (const a of [-7.6, -1.4, 6.2]) {
      const [x, z] = local(arch, a, -1.5);
      near.place('bench', site.free(x, roadEdgeAt(kit, x, z, -1), z, arch.turn), { area: wide.area });
    }
  }
  // Pool side.
  const inlet = face(kit, crossing(kit, STREAM, 10.6, BRIDGE_S), 1);
  if (inlet) {
    followRoad(kit, 'bridge_inlet', inlet, 1, 7.5);
    near.place('bridge_inlet', site.free(inlet.x, inlet.y, inlet.z, inlet.turn), wide);
    deck(kit, out, inlet, 1, 7.3);
  }
}

const p = new Vector3();

function edgeHeight(kit: Kit, s: number, side: -1 | 1): number {
  kit.path.toWorld(s, side * kit.site.edge(s, side), p);
  return p.y;
}

/** Height of the edge of the road beside a place next to it. */
function roadEdgeAt(kit: Kit, x: number, z: number, side: -1 | 1): number {
  const r = kit.path.nearest(x, z, 40);
  return r ? edgeHeight(kit, r.s, side) : 0;
}

function face(kit: Kit, at: { x: number; z: number; s: number } | null, side: -1 | 1): Face | null {
  if (!at) return null;
  // The road runs along (-sin, -cos) of its heading; outwards is a quarter turn from there.
  const heading = kit.site.heading(at.s);
  const [ox, oz] = [side * Math.cos(heading), -side * Math.sin(heading)];
  return { x: at.x, z: at.z, turn: Math.atan2(ox, oz), y: edgeHeight(kit, at.s, side) };
}

/** Parapet and string course follow the fall of the road, the arch below them stays level. Changes the model itself: it stands once. */
function followRoad(kit: Kit, name: string, at: Face, side: -1 | 1, half: number): void {
  const asset = kit.library.get(name);
  if (!asset || asset.lods.length < 2) return;
  const table: number[] = [];
  const cells = Math.ceil(half) + 2;
  for (let i = -cells; i <= cells; i++) {
    const [x, z] = local(at, i, 0);
    table.push(roadEdgeAt(kit, x, z, side) - at.y);
  }
  const drop = (x: number): number => {
    const u = Math.max(0, Math.min(cells * 2 - 0.001, x + cells));
    const i = Math.floor(u);
    return table[i] + (table[i + 1] - table[i]) * (u - i);
  };
  const ease = (a: number, b: number, v: number): number => {
    const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (const lod of asset.lods) {
    for (const g of [lod.solid, lod.print]) {
      const position = g?.attributes.position as BufferAttribute | undefined;
      if (!position) continue;
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i);
        const y = position.getY(i);
        const from = -1.5 - 4.5 * ease(4, 7.5, Math.abs(x));
        position.setY(i, y + drop(x) * ease(from, -0.2, y));
      }
    }
  }
}

/** Flagstones between the parapet of the road and the face. */
function deck(kit: Kit, out: ShapeBuilder, at: Face, side: -1 | 1, half: number): void {
  const { path, site } = kit;
  const ends = [-half, half].map((a) => path.nearest(...local(at, a, -0.3), 40)?.s ?? BRIDGE_S).sort((a, b) => a - b);
  const [ox, oz] = [Math.sin(at.turn), Math.cos(at.turn)];
  apron(out, site, side, ends[0], ends[1], (s) => {
    path.toWorld(s, 0, p);
    const h = site.heading(s);
    const [nx, nz] = [side * Math.cos(h), -side * Math.sin(h)];
    // From the middle of the road along its normal to the line of the face, 30 cm behind it.
    const reach = ((at.x - p.x) * ox + (at.z - p.z) * oz - 0.3) / Math.max(0.3, nx * ox + nz * oz);
    return [p.x + nx * reach, p.z + nz * reach];
  }, FLAGS);
}

// ---------------------------------------------------------------- the footbridge and its stairs

function footbridge(kit: Kit): void {
  const { site, near } = kit;
  const [[ax, az], [bx, bz]] = FOOTBRIDGE;
  const [cx, cz] = [(ax + bx) / 2, (az + bz) / 2];
  const [dx, dz] = [(bx - ax) / 14, (bz - az) / 14];
  const abutments = [-1, 1].map((k): Ground2 => [cx + dx * 7.8 * k, cz + dz * 7.8 * k]);
  const rock = abutments.map(([x, z]) => site.land(x, z, DECK - 0.4));
  // The designed height, unless the rock has grown higher than the abutments or the ledge under the arch.
  const y = Math.max(DECK, Math.min(DECK + 6, Math.max(...rock, site.land(cx, cz, DECK - 3.4) + 1.2) + 0.1));
  const area = kit.area([new Vector3(cx, y + 2, cz), new Vector3(ax, y + 1, az), new Vector3(bx, y + 1, bz)]);
  near.place('footbridge', site.free(cx, y, cz, Math.atan2(-dz, dx)), { area, detail: 1.7, fade: 3 });

  const stairs = kit.shape();
  abutments.forEach(([x, z], i) => {
    // Where the rock lies deeper than the block reaches, masonry goes on down to it.
    if (rock[i] < y - 3.9) terrace(stairs, site, { x, z, halfW: 0.7, halfD: 1.1, turn: Math.atan2(dx, dz), y: y - 3.4 }, { top: FIELD });
  });
  const ground = seenGround(site);
  stair(stairs, site, NORTH, { width: 1.4, ground, ...IN_SPRAY });
  const bank = (k: number): number => site.land(SLAB.x + SLAB.dx * k, SLAB.z + SLAB.dz * k, SLAB.y - 0.3);
  near.place('stone_slab', site.free(SLAB.x, Math.max(bank(-2), bank(2), bank(0) + 0.9) + 0.12, SLAB.z, Math.atan2(-SLAB.dz, SLAB.dx)), { area: kit.areaAt(BRIDGE_S) });
  stair(stairs, site, NORTH_UP, { width: 1.4, ...IN_SPRAY });
  stair(stairs, site, SOUTH, { width: 1.4, ground, ...IN_SPRAY });
  for (const { x, z, bearing } of REST) {
    const yard = yardAt(site, x, z, 1.7, 1.7, facing(bearing), 312);
    terrace(stairs, site, yard, { top: FLAGS, rim: 0.7 });
    near.place('bench', site.free(...at3(local(yard, 0, -0.8), yard.y), yard.turn), { area });
  }
  kit.raise('falls:stairs', stairs, { area });

  const foot = NORTH[0];
  const r = kit.path.nearest(foot[0], foot[1], 40);
  if (r) near.place('way_board', site.beside(r.s + 2.6, r.d + 1.1, { turn: site.heading(r.s - 34) - site.heading(r.s) }), { area: kit.areaAt(r.s) });
}

const at3 = ([x, z]: Ground2, y: number): [number, number, number] => [x, y, z];

// ---------------------------------------------------------------- culverts and scars

function culverts(kit: Kit, out: ShapeBuilder): void {
  const { path, site, near } = kit;
  /** From the top of the coping to the bed at the mouth. */
  const DEEP = 2.5;
  for (const { s, line } of CULVERTS) {
    const area = kit.areaAt(s);
    for (const side of [-1, 1] as const) {
      const name = side < 0 ? 'left' : 'right';
      if (path.wallHeight(s, name) > 1.2) {
        // The rill comes out of the wall into the channel at its foot.
        near.place('wall_spout', site.beside(s, side * (site.edge(s, side) + 0.02), { lift: 0.02, turn: (-side * Math.PI) / 2 }), { area });
        continue;
      }
      const at = crossing(kit, line, side * (site.edge(s, side) + 4.7), s);
      const head = face(kit, at, side);
      if (!at || !head) continue;
      const edge = head.y;
      if (site.landed) head.y = Math.min(edge - 0.02, site.land(at.x + Math.sin(head.turn) * 1.4, at.z + Math.cos(head.turn) * 1.4) + DEEP);
      near.place('culvert_stone', site.free(head.x, head.y, head.z, head.turn), { area });
      // On the inlet side the head reaches up to the road: the ground behind it is paved.
      if (head.y > edge - 0.5) {
        const [ox, oz] = [Math.sin(head.turn), Math.cos(head.turn)];
        apron(out, site, side, at.s - 2.1, at.s + 2.1, (q) => {
          path.toWorld(q, 0, p);
          const h = site.heading(q);
          const [nx, nz] = [side * Math.cos(h), -side * Math.sin(h)];
          const reach = ((at.x - p.x) * ox + (at.z - p.z) * oz - 0.1) / Math.max(0.3, nx * ox + nz * oz);
          return [p.x + nx * reach, p.z + nz * reach];
        }, { ...FLAGS, moss: 0.6 }, -0.04);
      }
    }
  }
}

/** Baskets of stone hold the road where the slope below it has slid, and the bank above the wall at the smaller scar. */
function scars(kit: Kit): void {
  const { site, near } = kit;
  const LONG = 3.02;
  const row = (from: number, to: number, side: -1 | 1, out: (s: number) => number, height: (s: number, d: number) => number, shift: number): void => {
    for (let s = from + shift; s < to; s += LONG) {
      const d = side * out(s);
      // Seen from the slope they show their front, which looks away from the road, or down to it from above the wall.
      const turn = below(side) ? (side * Math.PI) / 2 : (-side * Math.PI) / 2;
      const m = site.beside(s, d, { turn });
      m.elements[13] = height(s, d);
      near.place('gabion', m, { area: kit.areaAt(s), detail: 0.9 });
    }
  };
  const below = (side: number): boolean => side < 0;
  for (let k = 0; k < 3; k++) {
    row(3557 + k * 2, 3593 - k * 2, -1, (s) => site.edge(s, -1) + 1.15 + k * 1.12, (s) => edgeHeight(kit, s, -1) - 1.12 - k * 0.98, (k % 2) * 1.5);
  }
  const wall = (s: number): number => site.edge(s, 1) + kit.path.wallHeight(s, 'right') * 0.1 + 0.9;
  for (let k = 0; k < 2; k++) row(2665 + k * 1.5, 2679 - k * 1.5, 1, (s) => wall(s) + k * 1.05, (s) => site.ground(s, wall(s)) - 0.12 + k * 0.97, 0);
}
