import { Color, Matrix4, Quaternion, Vector3 } from 'three';
import type { Area, Batch } from '../../world/landmarks/batch';
import type { Kit, Mover } from '../../world/landmarks/kit';
import type { Point } from '../../world/landmarks/shapes';
import type { Site } from '../../world/landmarks/site';
import type { WorldView } from '../../world/types';

/** The line runs on one arc: centre, radius and the angle at the southern tunnel. Metres along it grow northwards. */
const ARC = { x: 490.03, z: -2939.58, r: 979.07, start: 2.02553 };
const LENGTH = 327.6;
/** Top of the rails. */
const RAIL_Y = 138;
const BAY = 17;
const SPEED = 16;
/** The player sets the train off here, and has the best view of the arches there. */
const TRIGGER = 1960;
const STAGE = 2290;

/** Locomotive and nine carriages: name, half its length over the couplers. */
const TRAIN: readonly (readonly [name: string, half: number])[] = [
  ['loco', 8.62], ['coach_f', 10.2], ['coach_a', 10.2], ['coach_c', 10.2], ['coach_a', 10.2], ['coach_e', 10.2],
  ['coach_b', 10.2], ['coach_d', 10.2], ['coach_b', 10.2], ['coach_d', 10.2],
];
const BOGIE = { loco: 5.2, coach: 6.9 };

const UP = new Vector3(0, 1, 0);
const AHEAD = new Vector3(0, 0, -1);

/** Viaduct, tunnel portals and the train on them. */
export class Railway implements Mover {
  /** Where the locomotive is while a train runs, for its sound. */
  position: Vector3 | null = null;
  /** Metres along the arc of the two portal faces. */
  private from = 5;
  private to = LENGTH - 5;

  private head = 0;
  private state: 'waiting' | 'running' | 'gone' = 'waiting';
  private pause = 0;
  private readonly cars: { handle: number; behind: number; half: number; bogie: number }[] = [];
  private train: Batch | null = null;
  private readonly spot = new Vector3();
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly q = new Quaternion();
  private readonly lean = new Quaternion();
  private readonly one = new Vector3(1, 1, 1);
  private readonly m = new Matrix4();

  private at(u: number, out: Vector3): Vector3 {
    const a = ARC.start + u / ARC.r;
    return out.set(ARC.x + ARC.r * Math.cos(a), RAIL_Y, ARC.z + ARC.r * Math.sin(a));
  }

  /** Turn that lays the X axis of a piece along the line. */
  private along(u: number): number {
    const a = ARC.start + u / ARC.r;
    return Math.atan2(-Math.cos(a), -Math.sin(a));
  }

  private groundAt(site: Site, u: number, across = 0): number {
    const a = ARC.start + u / ARC.r;
    const r = ARC.r + across;
    return site.land(ARC.x + r * Math.cos(a), ARC.z + r * Math.sin(a), RAIL_Y - 26);
  }

  constructor(kit: Kit) {
    const area = kit.area(this.crown());
    this.build(kit, area);
    this.couple(kit.moving('train', { shadows: true }));
    kit.animate(this);
  }

  private build(kit: Kit, area: Area): void {
    const { site, near: batch } = kit;
    this.findPortals(site);
    // Seen against the light from the road: a paler stone keeps its joints readable there.
    const look = { area, detail: 2.3, fade: 1.5, tint: new Color(1.4, 1.38, 1.32) };
    const p = new Vector3();
    const put = (name: string, u: number, y: number, stretch = 1, turn = 0): number => {
      this.at(u, p);
      return batch.place(name, site.free(p.x, y, p.z, this.along(u) + turn, new Vector3(stretch, 1, 1)), look);
    };
    const span = this.to - this.from;
    const bays = Math.round(span / BAY);
    const pitch = span / bays;
    let archBefore = false;
    for (let i = 0; i <= bays; i++) {
      const u = this.from + i * pitch;
      let high = -Infinity;
      for (let k = 0; k <= 4; k++) high = Math.max(high, this.groundAt(site, u + (pitch * k) / 4));
      // Where the hillside reaches up to the arches the line lies between two retaining walls.
      const arch = i < bays && high < RAIL_Y - 5;
      if (arch) put(i % 3 === 1 ? 'bay_b' : 'bay_a', u + pitch / 2, RAIL_Y, pitch / BAY);
      else if (i < bays) for (const k of [0.25, 0.75]) put('bay_solid', u + pitch * k, RAIL_Y, pitch / BAY);
      if (arch || archBefore) {
        put('pier', u, RAIL_Y);
        let low = Infinity;
        for (const [du, dv] of [[-2.6, -4.4], [2.6, -4.4], [2.6, 4.4], [-2.6, 4.4], [0, 0]]) low = Math.min(low, this.groundAt(site, u + du, dv));
        if (low < RAIL_Y - 12) put('pier_foot', u, low - 0.1);
      }
      archBefore = arch;
    }
    put('portal', this.from, RAIL_Y, 1, Math.PI);
    put('portal', this.to, RAIL_Y);
    this.cover(kit, area);
  }

  /** The tunnels begin where the hill closes over the line. */
  private findPortals(site: Site): void {
    if (!site.landed) return;
    const covered = (u: number): boolean => Math.max(this.groundAt(site, u), this.groundAt(site, u, -1.6), this.groundAt(site, u, 1.6)) > RAIL_Y + 0.9;
    let a = LENGTH / 2;
    let b = a;
    while (a > 0 && !covered(a)) a -= 1;
    while (b < LENGTH && !covered(b)) b += 1;
    // The vault behind the face is almost six metres deep and must not be filled by the slope.
    this.from = a + 6;
    this.to = b - 6;
  }

  /** Between the portal and the hill earth is heaped over the tunnel; a wall holds it back at the front. */
  private cover(kit: Kit, area: Area): void {
    const { site } = kit;
    const out = kit.shape();
    const wall = { surface: 'masonry', moss: 0.45 };
    const grass = { surface: 'hedge', tint: [0.62, 0.6, 0.32] as const, moss: 0.3 };
    /** Across the line: metres from it and how much of the full height the earth has there. */
    const profile = [[-15, 0], [-9, 0.62], [-4, 1], [4, 1], [9, 0.62], [15, 0]] as const;
    const ring = (u: number, top: number): Point[] =>
      profile.map(([across, k]) => {
        const a = ARC.start + u / ARC.r;
        const r = ARC.r + across;
        const x = ARC.x + r * Math.cos(a);
        const z = ARC.z + r * Math.sin(a);
        const land = site.land(x, z, RAIL_Y) - 0.4;
        return [x, Math.max(land, land + (top - land) * k), z];
      });
    for (const [face, step] of [[this.from, -1], [this.to, 1]] as const) {
      let end = face + step * 6;
      while (Math.abs(end - face) < 75 && this.groundAt(site, end) < RAIL_Y + 8.2) end += step * 2;
      end += step * 5;
      const front = face + step * 0.8;
      const n = Math.max(1, Math.round(Math.abs(end - front) / 5));
      let before = ring(front, RAIL_Y + 7.9);
      for (let k = 0; k + 1 < before.length; k++) {
        const foot = (p: Point): Point => [p[0], Math.min(p[1], RAIL_Y) - 6, p[2]];
        const [a, b] = step > 0 ? [before[k + 1], before[k]] : [before[k], before[k + 1]];
        out.quad(foot(a), foot(b), b, a, wall, [0.6, 0.6, 1, 1]);
      }
      for (let i = 1; i <= n; i++) {
        const now = ring(front + ((end - front) * i) / n, RAIL_Y + 7.9 + Math.min(1.4, i * 0.25));
        for (let k = 0; k + 1 < now.length; k++) {
          if (step < 0) out.quad(before[k], before[k + 1], now[k + 1], now[k], grass);
          else out.quad(before[k + 1], before[k], now[k], now[k + 1], grass);
        }
        before = now;
      }
    }
    kit.raise('rail-gallery', out, { area });
  }

  private couple(train: Batch): void {
    this.train = train;
    let behind = 0;
    for (const [name, half] of TRAIN) {
      behind += half;
      this.cars.push({ handle: train.place(name, this.m.identity(), { detail: 2.6 }), behind, half, bogie: name === 'loco' ? BOGIE.loco : BOGIE.coach });
      behind += half;
    }
  }

  private get tail(): number {
    const last = this.cars[this.cars.length - 1];
    return this.head - last.behind - last.half;
  }

  update(dt: number, view: WorldView): void {
    const s = view.playerS;
    if (this.state !== 'waiting' && s < TRIGGER - 25) this.stop('waiting');
    if (this.state === 'waiting' && s >= TRIGGER && s < 2720) {
      // Timed for the driver: fast or slow, the arches come into full view with the train on them.
      const speed = view.playerSpeed > 6 ? view.playerSpeed : 45;
      this.head = this.from + Math.max(-190, Math.min(210, 150 - (SPEED * (STAGE - s)) / speed));
      this.state = 'running';
    } else if (this.state === 'gone' && s >= TRIGGER && s < 2600) {
      this.pause -= dt;
      if (this.pause <= 0) {
        this.head = this.from - 4;
        this.state = 'running';
      }
    }
    if (this.state !== 'running' || !this.train) return;
    this.head += SPEED * dt;
    if (this.tail > this.to + 8) {
      this.stop('gone');
      this.pause = 25;
      return;
    }
    for (const car of this.cars) {
      const u = this.head - car.behind;
      const on = u + car.half > this.from - 5 && u - car.half < this.to + 5;
      this.train.show(car.handle, on);
      if (!on) continue;
      // The body rests on its two bogies, which follow the rails.
      this.at(u + car.bogie, this.a);
      this.at(u - car.bogie, this.b);
      this.spot.addVectors(this.a, this.b).multiplyScalar(0.5);
      this.a.sub(this.b).normalize();
      this.q.setFromAxisAngle(UP, Math.atan2(-this.a.x, -this.a.z));
      this.lean.setFromAxisAngle(AHEAD, 0.014 + 0.0035 * Math.sin(u * 0.31 + car.behind));
      this.m.compose(this.spot, this.q.multiply(this.lean), this.one);
      this.train.move(car.handle, this.m);
    }
    this.position = this.at(Math.max(this.from, Math.min(this.to, this.head - 8)), this.position ?? new Vector3());
  }

  /** Back to the start: the train waits in the tunnel again. */
  reset(): void {
    this.stop('waiting');
  }

  private stop(state: 'waiting' | 'gone'): void {
    this.state = state;
    this.position = null;
    for (const car of this.cars) this.train?.show(car.handle, false);
  }

  /** Points that show first, for the sight table. */
  private crown(): Vector3[] {
    const out: Vector3[] = [];
    for (let i = 0; i <= 8; i++) {
      const p = this.at(this.from + ((this.to - this.from) * i) / 8, new Vector3());
      p.y += 3.5;
      out.push(p);
    }
    return out;
  }
}
