import type { Difficulty, DriverInput } from '../core/types';
import type { Temper } from '../features/rivals/Temper';
import type { Vehicle } from '../vehicle/Vehicle';
import type { VehiclePhysics } from '../vehicle/VehiclePhysics';
import { createRandom } from '../world/road/noise';
import type { RoadPath } from '../world/RoadPath';
import type { RacingLine } from './RacingLine';

export type DrivingStyle = 'aggressive' | 'technical' | 'defensive' | 'speed';

/** Character of a driver. Skill comes from the difficulty, the limits from the car, whichever it is. */
export interface Personality {
  id: string;
  name: string;
  style: DrivingStyle;
  /** One line for menus and results. */
  /** Factors on the cornering and braking commitment of the difficulty. */
  corner: number;
  brake: number;
  /** 0..1: how many of the tight bends are drifted. */
  drift: number;
  /** Energy at which boost is lit when the road allows it. */
  tank: number;
  /** 0..1: how close it follows and how readily it pulls out. */
  attack: number;
  /** 0..1: how much it moves over to cover a car behind. */
  defence: number;
  /** 0..1: chance of taking a ramp. */
  daring: number;
}

export const PERSONALITIES: readonly Personality[] = [
  { id: 'bao-phong', name: 'Bảo Phong', style: 'aggressive', corner: 1.01, brake: 1.06, drift: 0.7, tank: 40, attack: 1, defence: 0.4, daring: 0.6 },
  { id: 'dieu-linh', name: 'Diệu Linh', style: 'technical', corner: 1.02, brake: 0.98, drift: 0.45, tank: 60, attack: 0.55, defence: 0.3, daring: 0.2 },
  { id: 'khac-truong', name: 'Khắc Trường', style: 'defensive', corner: 0.99, brake: 0.97, drift: 0.35, tank: 55, attack: 0.35, defence: 1, daring: 0.15 },
  { id: 'hai-dang', name: 'Hải Đăng', style: 'speed', corner: 0.975, brake: 1.03, drift: 0.4, tank: 95, attack: 0.75, defence: 0.35, daring: 0.8 },
  { id: 'tuong-van', name: 'Tường Vân', style: 'technical', corner: 1, brake: 1, drift: 1, tank: 55, attack: 0.6, defence: 0.25, daring: 0.5 },
  { id: 'gia-kiet', name: 'Gia Kiệt', style: 'aggressive', corner: 0.99, brake: 1.1, drift: 0.55, tank: 45, attack: 0.9, defence: 0.6, daring: 0.45 },
  { id: 'minh-sa', name: 'Minh Sa', style: 'speed', corner: 0.985, brake: 1, drift: 0.5, tank: 90, attack: 0.65, defence: 0.45, daring: 0.7 },
];

interface Skill {
  /** Share of grip and of braking power the driver dares to use. */
  corner: number;
  brake: number;
  /** Fastest the driver is comfortable with, m/s in a car that reaches 235 km/h, and how quickly the right foot goes down, 1/s. */
  nerve: number;
  foot: number;
  /** How far the car strays from the ideal line, metres. */
  stray: number;
  /** 0..1 scale on the personality's drifting, and on how well boost chances are used. */
  drift: number;
  boost: number;
  /** Seconds after the start signal before the throttle opens. */
  start: number;
  /** How much less than `corner` and `brake` the last of the field dares, as a share: somebody to catch after a mistake. */
  spread: number;
}

const SKILL: Record<Difficulty, Skill> = {
  easy: { corner: 0.56, brake: 0.46, nerve: 53, foot: 1, stray: 0.8, drift: 0.2, boost: 0.35, start: 0.55, spread: 0.25 },
  normal: { corner: 0.685, brake: 0.585, nerve: 63, foot: 2.3, stray: 0.5, drift: 0.5, boost: 0.6, start: 0.35, spread: 0 },
  hard: { corner: 0.765, brake: 0.66, nerve: 80, foot: 3.5, stray: 0.28, drift: 0.8, boost: 0.85, start: 0.22, spread: 0 },
  expert: { corner: 0.86, brake: 0.78, nerve: 80, foot: 7, stray: 0.12, drift: 1, boost: 1, start: 0.14, spread: 0 },
};

const PLAN_TIME = 1 / 15;
/** Seconds between turning the wheel and the car answering; the path is read this far ahead. */
const REACTION = 0.2;
/** Candidate side steps from the racing line, metres. */
const LANES = [0, -1.3, 1.3, -2.6, 2.6, -3.9, 3.9, -5.2, 5.2, -6.5, 6.5, -7.8, 7.8];
/** The distances below are meant for two cars of this size, metres. Others need as much more or less as they are larger or smaller. */
const LENGTH = 4.45;
const WIDTH = 1.94;
/** Cars this far apart along the road, middle to middle, are clear of each other. */
const CLEAR = 7.5;
/** Slower than this, m/s, a car stands in the way: it is given a wide berth and nobody queues behind it. */
const PARKED = 3;
/** Middle to middle: cars closer than this are in the same lane. */
const LANE = 2.15;
/** Further out than any road: no neighbour limits the path on this side. */
const FREE = 12;
/** Most of the shoulder a path uses, metres. */
const VERGE = 0.6;
/** Braking behind a slower car, m/s². */
const EASY_BRAKES = 7;
/** Seconds without getting this many metres ahead, after which a driver is let through. */
const PATIENCE = 8;
const GOT_ON = 12;
const NOBODY: readonly Vehicle[] = [];
/** Share of the brakes counted on to stop behind a standing car. */
const SURE_BRAKES = 0.75;
/** Steering beyond full lock, as a multiple of it, that makes a driver lift. */
const ASK_TOO_MUCH = 1.3;
/** Sideways push of a lane change, m/s², at leisure and with a car alongside. */
const EASY_PUSH = 7;
const HARD_PUSH = 14;

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
/** Metres of the road between two cars that go for their width, and because the other one does not point down the road. */
const girth = (me: VehiclePhysics, o: VehiclePhysics): number =>
  me.halfWidth + o.halfWidth - WIDTH + o.halfLength * Math.abs(Math.sin(o.roadAngle)) - o.halfWidth * (1 - Math.abs(Math.cos(o.roadAngle)));
/** The same along the road: how much longer than usual the two are. */
const longer = (me: VehiclePhysics, o: VehiclePhysics): number => me.halfLength + o.halfLength - LENGTH;

/**
 * Drives a Vehicle through the same DriverInput as the player.
 *
 * The path is the racing line plus a side step that moves smoothly: to pass, to cover, to a ramp, or away from a car
 * alongside. Steering is feed-forward from the curvature of that path plus damped feedback. Speed follows a profile
 * made from the real grip and brakes.
 */
export class OpponentAI {
  /** Got nowhere for so long that it is let through: it drives on as if it were alone, and nobody collides with it. */
  jammed = false;
  readonly name: string;
  readonly personality: Personality;

  private readonly car: VehiclePhysics;
  private readonly vehicle: Vehicle;
  private readonly path: RoadPath;
  private readonly line: RacingLine;
  private readonly skill: Skill;
  /** Null for a driver whom nobody disturbs. */
  private readonly temper: Temper | null;
  private readonly random: () => number;
  private readonly out: DriverInput = { throttle: 0, brake: 0, steer: 0, drift: false, nitro: false };
  private readonly limits: Float64Array;
  /** Per bend of the track: will it be drifted? */
  private readonly slides: boolean[];
  private readonly phase: number;
  private readonly tank: number;
  /** The speed this driver is comfortable with in this car, m/s. */
  private readonly nerve: number;
  /** Natural frequency of a lane change, 1/s. */
  private readonly haste: number;

  private clock = 0;
  private think = 0;
  /** Where the car was when it last got ahead, and for how long it has not. */
  private mark = 0;
  private idle = 0;
  /** Side step from the racing line: where it is, how it moves, where it is going. */
  private shift = 0;
  private shiftRate = 0;
  private shiftPush = 0;
  private goal = 0;
  /** Seconds for which the chosen side is kept if nothing speaks against it. */
  private decided = 0;
  /** Share of the usual speed in a bend that the tires of the day allow. Set on the grid. */
  tires = 1;
  /** The same for the road, where a weather that changes during the race makes it wetter than the line was found for. */
  road = 1;
  /** The part of the road that cars alongside leave free, as limits for the path. */
  private lo = -FREE;
  private hi = FREE;
  /** Metres of the shoulder the path may use: some of it with a car alongside or a slow one in the way. */
  private verge = 0;
  private blocked = false;
  /** The next car that stands on the road, the side it is passed on (+1 = right), how far over that is, and failed attempts. */
  private hurdle: VehiclePhysics | null = null;
  private side = 0;
  private brink = 0;
  private tries = 0;
  /** Speed limits next to the profile: the car ahead, and bends of the path that the racing line does not have. */
  private follow = Infinity;
  private detour = Infinity;
  /** Speed at which the tyres could do what the steering asks for right now. */
  private wide = Infinity;
  /** Somebody is close enough to be hit by a car that slides. */
  private company = false;
  /** Lateral position on the ramp to take, or null. */
  private ramp: number | null = null;
  private rampAsked = -1;
  /** Radians left to turn in the bend the car is in. */
  private turnLeft = 0;
  /** Seconds of open road ahead at boost speed. */
  private open = 0;
  /** Seconds of standing still, and the manoeuvre that ends it: 0 none, +1 forwards, -1 backwards. */
  private stuck = 0;
  private gear = 0;
  /** Which way the nose goes round in the manoeuvre, +1 = left, the angle it backs out to, seconds since the last change. */
  private round = 1;
  private lean = 0;
  private leg = 0;

  constructor(o: { vehicle: Vehicle; path: RoadPath; line: RacingLine; personality: Personality; difficulty: Difficulty; seed: number; /** Form of the day: 0 the best of the field, 1 its last. */ form?: number; temper?: Temper | null }) {
    this.vehicle = o.vehicle;
    this.car = o.vehicle.physics;
    this.path = o.path;
    this.line = o.line;
    this.personality = o.personality;
    this.name = o.personality.name;
    this.skill = SKILL[o.difficulty];
    this.temper = o.temper ?? null;
    this.random = createRandom(o.seed);
    this.phase = this.random() * 100;
    this.think = this.random() * PLAN_TIME;
    const { corner, brake, drift, tank } = o.personality;
    const dares = 1 - this.skill.spread * (o.form ?? 0);
    this.slides = o.path.def.bends.map((b) => Math.min(b.radius, b.radiusEnd ?? b.radius) < 135 && this.random() < drift * this.skill.drift);
    // A slide pulls harder than plain grip, so a bend that will be drifted may be entered a little faster.
    const { bends } = o.path.def;
    this.limits = o.line.limits({
      corner: this.skill.corner * corner * dares,
      brake: this.skill.brake * brake * dares,
      cornerAt: (s) => (bends.some((b, i) => this.slides[i] && s > b.from && s < b.to) ? 1.07 : 1),
    });
    this.tank = clamp(tank + (this.random() - 0.5) * 16, 14, 96);
    this.haste = 1.9 + o.personality.attack * 0.6;
    // A faster car feels slower.
    this.nerve = (this.skill.nerve * dares ** 0.5 * o.vehicle.spec.tuning.engine.topSpeed) / (235 / 3.6);
  }

  update(dt: number, cars: readonly Vehicle[]): DriverInput {
    const { car, out } = this;
    // At the start, and after being knocked off the path.
    if (this.clock === 0 || Math.abs(car.d - this.aim(car.s)) > 2.2) this.rejoin();
    this.clock += dt;
    this.idle = this.clock < 3 || Math.abs(car.s - this.mark) > GOT_ON ? 0 : this.idle + dt;
    if (this.idle === 0) this.mark = car.s;
    this.jammed = this.idle > PATIENCE;
    if (this.jammed) cars = NOBODY;
    this.temper?.update(dt, this.vehicle, cars);
    out.drift = out.nitro = false;
    if (this.recover(dt)) return out;
    this.giveRoom(dt, cars);
    this.think -= dt;
    if (this.think <= 0) {
      this.think += PLAN_TIME;
      this.lookAhead();
      this.plan(cars);
    }
    const v = Math.max(car.speed, 4);
    this.stepAside(dt, v);
    this.steer(v, this.wantedBend(v));
    this.pace(dt, v);
    this.boost(v);
    if (this.clock < this.skill.start) out.throttle = 0;
    return out;
  }

  // --- Path ------------------------------------------------------------------------------------------------------

  /** Where the driver wants to be at a station, given lane, ramp, road width and neighbours. */
  private wish(s: number): number {
    const { line } = this;
    let d = this.ramp ?? line.clampOffset(s, line.offsetAt(s) + this.goal, this.verge);
    if (this.hurdle && Math.abs(s - this.hurdle.s) < CLEAR) d = this.side > 0 ? Math.max(d, this.brink) : Math.min(d, this.brink);
    return clamp(d, this.lo, this.hi);
  }

  /**
   * Moves the side step towards the wish: a critically damped follower with no more push than the tyres have left, and
   * never so fast that this push could not stop it in time.
   */
  private stepAside(dt: number, v: number): void {
    const { line, car, crowded } = this;
    const w = crowded ? 3.6 : this.haste;
    // In a slide the tail hangs out by about this much and needs the shoulder for itself.
    const tail = car.halfLength * Math.abs(Math.sin(car.slip));
    this.verge = clamp(this.verge + (crowded || this.blocked ? 2.4 : -0.9) * dt, 0, Math.max(0, VERGE - tail));
    // Such a follower lags 2 / w behind, so it looks that far ahead.
    const s = car.s + (v * 2) / w;
    const way = this.wish(s) - line.offsetAt(s) - this.shift;
    const bend = v * v * line.curvatureAt(car.s);
    const soon = v * v * line.curvatureAt(car.s + v * 0.8);
    const most = crowded ? HARD_PUSH : EASY_PUSH;
    const hold = 0.96 * car.grip;
    let rate = this.shiftRate + clamp(w * w * way - 2 * w * this.shiftRate, -clamp(hold - bend, 2, most), clamp(hold + bend, 2, most)) * dt;
    // What is left to stop it with, also when a bend is about to need the grip.
    const stop = clamp(rate > 0 ? hold - Math.max(bend, soon) : hold + Math.min(bend, soon), 1, most);
    const stoppable = 0.5 + Math.sqrt(1.6 * stop * Math.max(0, Math.sign(rate) * way));
    if (Math.abs(rate) > stoppable) rate = Math.sign(rate) * Math.max(stoppable, Math.abs(rate) - HARD_PUSH * dt);
    rate = clamp(rate, -0.5 * car.speed, 0.5 * car.speed);
    this.shiftPush = (rate - this.shiftRate) / dt;
    this.shiftRate = rate;
    this.shift += rate * dt;
  }

  /** The path goes on from where the car is, the way it is moving. */
  private rejoin(): void {
    const { car, line } = this;
    this.shift = car.d - line.offsetAt(car.s);
    this.shiftRate = car.roadDrift - ((line.offsetAt(car.s + 2) - line.offsetAt(car.s - 2)) / 4) * car.roadSpeed;
    this.shiftPush = 0;
  }

  /** Where the path is `t` seconds from now, at a station the car reaches by then, when it goes for a side step. */
  private passing(s: number, t: number, goal: number): number {
    const { line, haste, car } = this;
    const e = this.shift - goal;
    const way = (e + (this.shiftRate + haste * e) * t) * Math.exp(-haste * t) - e;
    // No further than the push of a lane change carries it, or two arcs of the tightest turn at walking pace.
    const most = Math.min(0.35 * EASY_PUSH * t * t, Math.max(0, s - car.s) ** 2 / 28);
    const coasting = this.shiftRate * t;
    return line.clampOffset(s, line.offsetAt(s) + this.shift + clamp(way, coasting - most, coasting + most), this.verge);
  }

  /** Somebody alongside limits the path. */
  private get crowded(): boolean {
    return this.lo > -FREE || this.hi < FREE;
  }

  /**
   * What the edge of the road takes away from the side step at a station, metres: where the racing line swings out
   * quickly, the side step comes back too late. Also with a car alongside, or that would push this one into the wall.
   * Only a ramp lies beyond that edge.
   */
  private trim(s: number, more = 0): number {
    if (this.ramp !== null) return 0;
    const d = this.line.offsetAt(s) + this.shift + more;
    return this.line.clampOffset(s, d, this.verge, Math.min(0.5, 0.4 * Math.abs(this.shift))) - d;
  }

  /** 1 where the side step moves the path, 0 where the edge of the road holds it. */
  private loose(s: number): number {
    return 1 + (this.trim(s, 0.1) - this.trim(s, -0.1)) / 0.2;
  }

  /** Curvature of the path, 1/m: the racing line's as seen from the side step, and what the edge adds. */
  private curve(s: number, later = 0): number {
    const h = 6;
    const k = this.line.curvatureAt(s);
    // By the time the car is there the side step has moved on.
    const more = this.shiftRate * later;
    const e = this.trim(s, more);
    // The side step also moves on between the three places. Left out, a quick one along the edge looks like a sharp bend.
    const step = (this.shiftRate * h) / Math.max(this.car.speed, 4);
    return k / (1 + k * (this.shift + more + e)) - (this.trim(s + h, more + step) - 2 * e + this.trim(s - h, more - step)) / (h * h);
  }

  /** The path at this moment: racing line, side step, and the small wandering of a human hand. */
  private aim(s: number): number {
    const u = s + this.phase * 40;
    const d = this.line.offsetAt(s) + this.shift + this.trim(s) + this.skill.stray * (0.7 * Math.sin(u * 0.024) + 0.3 * Math.sin(u * 0.043 + this.phase));
    return this.temper && this.temper.aside !== 0 ? this.line.clampOffset(s, clamp(d + this.temper.aside, this.lo, this.hi), this.verge) : d;
  }

  /** Curvature that brings the car onto its path: the path's own, plus damped feedback. Positive = left. */
  private wantedBend(v: number): number {
    const { car, path } = this;
    const { s, d } = car;
    const reach = REACTION * v;
    const near = this.curve(s);
    const ahead = this.curve(s + reach, REACTION);
    // Course against the direction of the path, and offset from it, after the reaction time of the car.
    const loose = this.loose(s);
    const slope = (this.aim(s + 2) - this.aim(s - 2)) / 4 / (1 + path.curvatureAt(s) * d) + (loose * this.shiftRate) / v;
    let course = car.roadAngle - car.slip + Math.atan(slope);
    const off = clamp(d - this.aim(s), -2.2, 2.2) - Math.sin(course) * reach;
    // The nose tells where the car will go next, except in a slide.
    const turning = car.yawRate + (car.turnRate - car.yawRate) * this.vehicle.drift.blend;
    course += (turning - v * near) * REACTION;
    const w = 2;
    return ahead + (w * w * off - loose * this.shiftPush) / (v * v) - (2 * w * Math.sin(clamp(course, -1.2, 1.2))) / v;
  }

  private steer(v: number, bend: number): void {
    const { car, out, vehicle } = this;
    const { drift } = vehicle;
    let steer = -bend / car.steerLimit(v, Math.sign(bend));
    // Running wide: whoever asks for much more than there is comes off the throttle.
    const excess = Math.abs(steer) / ASK_TOO_MUCH;
    this.wide = excess > 1 && v > 15 && drift.blend === 0 ? v / Math.sqrt(excess) : Infinity;
    const t = vehicle.spec.tuning.drift;
    if (drift.blend > 0) {
      // Inverse of DriftSystem: which wheel position gives this much cornering force?
      const share = (bend * drift.turn * v * v) / (car.grip * t.cornering);
      const into = share > t.neutralPull ? (share - t.neutralPull) / (1 - t.neutralPull) : (share - t.neutralPull) / (t.neutralPull - t.counterPull);
      steer += (-clamp(into, -0.8, 1) * drift.turn - steer) * drift.blend;
    }
    const slide = Math.abs(car.slip);
    if (drift.active) out.drift = this.turnLeft > 0.55 * slide + 0.04 && v > 15 && bend * drift.turn > -0.004;
    else if (!this.company) {
      const i = this.bendAt(car.s + v * 0.2);
      const load = (Math.abs(bend) * v * v) / car.grip;
      const into = i >= 0 && this.slides[i] && (this.path.def.bends[i].dir === 'L' ? bend : -bend) > 0;
      out.drift = into && v > t.minSpeed + 0.5 && load > 0.7 && this.turnLeft > 0.6 && car.wheelsDown === 4;
    }
    out.steer = clamp(steer, -1, 1);
  }

  /** Throttle and brakes along the speed profile, never faster than the car ahead allows. */
  private pace(dt: number, v: number): void {
    const { out, line, limits, car, skill, nerve } = this;
    const { brakes } = this.vehicle.spec.tuning;
    const s = car.s + v * 0.05;
    const other = Math.min(this.follow, this.detour, this.wide, this.vehicle.nitro.level > 0 ? Infinity : nerve);
    // Past a standing car nobody drives at the limit of the tyres.
    const care = this.tires * this.road * (this.hurdle ? 0.88 : this.temper ? this.temper.pace : 1);
    const here = Math.min(line.read(limits, s) * care, other);
    const soon = Math.min(line.read(limits, s + v * 0.12) * care, other);
    const error = here - v;
    if (error < -0.4 || (error < 0.8 && soon < here - 0.6)) {
      const slowing = (v - Math.min(soon, here + 1)) / 0.12 / brakes.decel;
      out.throttle = 0;
      // Over the comfortable speed on a straight a driver lifts; the pedal is for bends and for cars.
      // And on the spot it would be the reverse gear.
      out.brake = here === nerve || car.forwardSpeed < 0.5 ? 0 : clamp(Math.max(slowing * 0.8, -error * 0.3), 0, here === this.wide ? 0.25 : 1);
    } else {
      out.brake = 0;
      out.throttle = Math.min(out.throttle + skill.foot * dt, clamp(0.45 + error * 0.6, 0, 1));
    }
  }

  private boost(v: number): void {
    const { vehicle, skill, out } = this;
    const { nitro, drift } = vehicle;
    const left = this.path.def.length - this.car.s;
    if (nitro.level > 0) {
      out.nitro = this.open > 0.5 && this.follow > v && (skill.boost > 0.5 || nitro.level < 2);
      return;
    }
    if (drift.active || this.car.wheelsDown < 4 || Math.min(this.follow, this.detour) < v + 4 || out.brake > 0) return;
    // Late in the race nothing is saved any more.
    const tank = left < 700 && left > 0 ? 14 : this.tank;
    const need = 1.2 + (1 - skill.boost) * 1.8 + (nitro.energy > vehicle.spec.tuning.boost.need[1] ? 0.7 : 0);
    out.nitro = nitro.energy >= tank && this.open > need;
  }

  // --- Looking around --------------------------------------------------------------------------------------------

  private bendAt(s: number): number {
    const { bends } = this.path.def;
    for (let i = 0; i < bends.length; i++) if (s >= bends[i].from && s < bends[i].to) return i;
    return -1;
  }

  private lookAhead(): void {
    const { car, line, limits, path, skill } = this;
    const { s } = car;
    const v = Math.max(car.speed, 8);
    // Angle still to turn in this bend.
    this.turnLeft = 0;
    const side = Math.sign(line.curvatureAt(s + v * 0.25));
    for (let q = s; q < s + 220; q += 5) {
      const k = line.curvatureAt(q) * side;
      if (q > s + v * 0.3 && k < 0.0025) break;
      this.turnLeft += Math.max(0, k) * 5;
    }
    // Seconds at boost speed before the brakes or the grip have a say.
    const fast = Math.max(v, 45) + 3;
    this.open = 0;
    while (this.open < 4.6 && line.read(limits, s + fast * this.open) > v + 1.5) this.open += 0.2;

    // Where the wish bends harder than the racing line, it takes a lower speed than the profile says.
    this.detour = Infinity;
    const slow = 0.6 * skill.brake * this.vehicle.spec.tuning.brakes.decel;
    const h = Math.max(10, v * 0.4);
    for (let t = 0.2; t < 1.5; t += 0.4) {
      const q = s + v * t;
      const d = this.wish(q);
      const k = path.curvatureAt(q);
      const twist = (this.wish(q + h) - 2 * d + this.wish(q - h)) / (h * h);
      const bend = Math.abs(k / (1 + k * d) - twist);
      if (bend < Math.abs(line.curvatureAt(q)) * 1.08 + 8e-4) continue;
      this.detour = Math.min(this.detour, Math.sqrt((car.grip * skill.corner) / bend + 2 * slow * (t - 0.2) * v));
    }

    const { ramps } = path.def;
    const r = ramps.find((ramp) => s < ramp.to + 40) ?? ramps[ramps.length - 1];
    if (!r) return;
    if (s > r.to + 20 && car.wheelsDown > 2) this.ramp = null;
    else if (s > r.from - 240 && s < r.from - 150 && this.rampAsked !== r.from) {
      this.rampAsked = r.from;
      if (this.random() < this.personality.daring * (0.4 + 0.6 * skill.boost)) this.ramp = (r.dMin + r.dMax) / 2;
    } else if (this.ramp === null && s > r.from - 60 && s < r.from && car.d > r.dMin - 1) {
      // Too close to get past it: straight over the top.
      this.ramp = clamp(car.d, r.dMin + 1, r.dMax - 1);
    }
  }

  /** Cars alongside, now or in a moment, keep their part of the road. */
  private giveRoom(dt: number, cars: readonly Vehicle[]): void {
    const { car } = this;
    const width = LANE + 0.35 - 0.2 * this.personality.attack;
    let lo = -Infinity;
    let hi = Infinity;
    this.company = false;
    for (const other of cars) {
      const o = other.physics;
      const gap = o.s - car.s;
      const later = gap + (o.roadSpeed - car.roadSpeed) * 0.4;
      if (other === this.vehicle || gap < -14 || Math.min(gap, later) > 14 || this.passesOver(o)) continue;
      const aside = o.d - car.d;
      if (Math.abs(gap) < 9 && Math.abs(aside) < 6) this.company = true;
      const apart = gap * later < 0 ? 0 : Math.min(Math.abs(gap), Math.abs(later));
      if (apart > 5.3 || Math.abs(aside) < 1.4) continue;
      const theirs = o.d + 0.2 * o.roadDrift;
      if (aside < 0) lo = Math.max(lo, theirs + width + girth(car, o));
      else hi = Math.min(hi, theirs - width - girth(car, o));
    }
    // Boxed in from both sides: the middle.
    if (lo > hi) lo = hi = (lo + hi) / 2;
    // Room that has become free is taken back without haste.
    this.lo = Math.max(lo, this.lo - 4 * dt, -FREE);
    this.hi = Math.min(hi, this.hi + 4 * dt, FREE);
  }

  /** One of the two is flying over the other. */
  private passesOver(o: VehiclePhysics): boolean {
    return Math.abs(o.s - this.car.s) < 14 && Math.abs(o.y - this.car.y) > 2.5;
  }

  /** Chooses the side step that costs least: near the racing line, away from everybody's path. */
  private plan(cars: readonly Vehicle[]): void {
    const { car, line, personality } = this;
    const now = Math.max(car.speed, 5);
    // Held up by somebody: think at the speed that would be possible.
    const allowed = line.read(this.limits, car.s + now * 0.3);
    const v = this.follow < allowed ? Math.min(allowed, now + 2.5 + 2.5 * personality.attack) : now;
    const margin = 2.75 - 0.4 * personality.attack;
    // The road has to be wide enough for a lane a second from now, or where the next slow car is met.
    let there = car.s + v;
    this.blocked = false;
    for (const other of cars) {
      const o = other.physics;
      if (o.s < car.s || o.s > car.s + Math.max(60, 4.5 * v) || o.roadSpeed > 0.5 * v || this.passesOver(o)) continue;
      this.blocked = true;
      there = Math.min(there, o.s);
    }
    this.evade(cars, v);
    const { hurdle, side } = this;
    // The lane that just clears a standing car, and those further out on the same side.
    const least = hurdle ? this.brink - side * this.nearest(hurdle, side) : 0;
    let best = Infinity;
    let danger = 0;
    let goal = hurdle ? least : 0;
    for (let i = hurdle ? -1 : 0; i < LANES.length; i++) {
      const lane = i < 0 ? least : LANES[i];
      if (hurdle && side * (lane - least) < 0) continue;
      if (i >= 0 && this.cut(there, lane) > 1.4) continue;
      const effort = 0.3 * Math.abs(lane) + (this.decided > 0 ? 0.7 : 0.3) * Math.abs(lane - this.goal) + 0.25 * Math.abs(lane - this.shift);
      let risk = 0;
      for (const other of cars) {
        if (other === this.vehicle || this.stands(other.physics)) continue;
        risk += this.risk(other.physics, lane, v, margin);
        if (effort + risk >= best) break;
      }
      if (effort + risk < best) {
        best = effort + risk;
        danger = risk;
        goal = lane;
      }
    }
    this.decided -= PLAN_TIME;
    if (Math.abs(goal - this.goal) > 1) this.decided = 1.2;
    this.goal = goal === 0 ? this.cover(cars, now) : goal;

    this.follow = Infinity;
    for (const other of cars) {
      const o = other.physics;
      const gap = o.s - car.s;
      // Two abreast and one gap beside a standing car: whoever is nearer to the gap goes first.
      if (hurdle && other !== this.vehicle && !this.stands(o) && gap > -7 && gap < 12 && side * (o.d - car.d) > 1 && hurdle.s - car.s < 3.5 * v) {
        this.follow = Math.min(this.follow, Math.max(5, o.roadSpeed - 0.6 * (13 - gap)));
      }
      if (other === this.vehicle || gap <= 1.5 || gap > 260 || this.passesOver(o)) continue;
      if (this.stands(o)) {
        // Never faster than it takes to stop behind it, until the car is on a course that clears it; and the closer it
        // passes, the slower.
        const right = o === hurdle ? side : Math.sign(line.offsetAt(o.s) + this.goal - o.d) || 1;
        const room = Math.max(0, gap - car.halfLength - this.half(o) - 1.2);
        // Off its path it comes closer than planned, and a neighbour in the last seconds keeps it from getting there.
        const wide = Math.min(0, right * (car.d - this.aim(car.s)) + 0.3);
        let way = Math.min(this.edge(o.s, right), this.nearest(o, right) + right * this.shift);
        if (gap < 2.2 * now) way = Math.min(way, right > 0 ? this.hi : -this.lo);
        // Well off it, what counts is where the car is really going.
        if (wide < -0.3) way = Math.min(way, right * (car.d + car.roadDrift * Math.min(1.2, room / now)) - wide);
        let air = way + wide - right * o.d - this.berth(o);
        if (room < 12) air = Math.min(air, right * (car.d - o.d) - this.berth(o) + 0.2);
        const past = air > 0.1 ? 8 + 45 * air : 0;
        this.follow = Math.min(this.follow, Math.sqrt(past * past + 2 * SURE_BRAKES * this.vehicle.spec.tuning.brakes.decel * room));
        continue;
      }
      // What counts is the path at the moment of meeting. In no hurry to meet, a car close ahead still counts.
      const free = Math.max(0, gap - 5 - longer(car, o));
      const mine = this.ramp === null ? this.passing(car.s + free, free / Math.max(8, now - o.roadSpeed), this.goal) : this.wish(o.s);
      if (Math.abs(o.d - mine) > LANE + girth(car, o) + 0.008 * Math.max(0, now - o.roadSpeed)) continue;
      const theirs = Math.max(0, o.roadSpeed);
      const parked = o.roadSpeed < PARKED;
      const room = Math.max(0, gap - 5.1 - longer(car, o) - 1.4 * (1 - personality.attack) - (hurdle ? 0.25 * now : 0) - (parked ? 6 + Math.max(0, -o.roadSpeed) : 0));
      const limit = Math.sqrt(theirs * theirs + 2 * EASY_BRAKES * room) + (room < 1 ? -1 : 0.4);
      // Round a parked car at walking pace as soon as there is a way.
      this.follow = Math.min(this.follow, parked && danger < 5 ? Math.max(4, limit) : limit);
    }
  }

  /** A car that stands in the way of the race. On the grid they all stand. */
  private stands(o: VehiclePhysics): boolean {
    return this.clock > 3 && o.speed < (o === this.hurdle ? 2 : 1) * PARKED;
  }

  /** Half the length of road another car takes up as it stands there. */
  private half(o: VehiclePhysics): number {
    return o.halfLength * Math.abs(Math.cos(o.roadAngle)) + o.halfWidth * Math.abs(Math.sin(o.roadAngle));
  }

  /** Middle to middle across the road when this car just touches another in passing. */
  private berth(o: VehiclePhysics): number {
    return this.car.halfWidth + o.halfWidth * Math.abs(Math.cos(o.roadAngle)) + o.halfLength * Math.abs(Math.sin(o.roadAngle));
  }

  /** Furthest a car drives to that side of the road (+1 = right), measured towards it. */
  private edge(s: number, side: number): number {
    const { path, car } = this;
    return path.lookup(side > 0 ? path.halfRight : path.halfLeft, s) - car.halfWidth - 0.3 + VERGE;
  }

  /** How far to that side (+1 = right) the racing line stays at least while this car goes past another. */
  private nearest(o: VehiclePhysics, side: number): number {
    const reach = this.car.halfLength + this.half(o) + 1;
    let least = Infinity;
    for (let i = -2; i <= 2; i++) least = Math.min(least, side * this.line.offsetAt(o.s + (i * reach) / 2));
    return least;
  }

  /** Picks the gap beside the next car that stands on the road, early, and keeps to it until it is passed. */
  private evade(cars: readonly Vehicle[], v: number): void {
    const { car, line } = this;
    let next: VehiclePhysics | null = null;
    for (const { physics: o } of cars) {
      const gap = o.s - car.s;
      if (o === car || gap < -car.halfLength - this.half(o) - 0.5 || gap > Math.max(60, 4.5 * v) || !this.stands(o) || this.passesOver(o)) continue;
      if (!next || o.s < next.s) next = o;
    }
    if (next !== this.hurdle) this.tries = this.side = 0;
    this.hurdle = next;
    if (!next) return;
    const at = next.s;
    const lo = -this.edge(at, -1);
    const hi = this.edge(at, 1);
    // Far off a change of sides costs little; squeezing past costs speed.
    const effort = clamp((2 * v) / Math.max(1, at - car.s), 0.3, 1.5);
    const here = line.offsetAt(at) + this.shift;
    const kept = this.side;
    // The faster, the more air.
    const air = 0.6 + 0.022 * v;
    let best = Infinity;
    for (const { physics: o } of cars) {
      if (o === car || Math.abs(o.s - at) > 14 || !this.stands(o)) continue;
      for (const side of [-1, 1]) {
        const wanted = o.d + side * (this.berth(o) + air);
        const d = clamp(wanted, lo, hi);
        const tight = Math.abs(wanted - d);
        if (tight > air - 0.15 || cars.some(({ physics: q }) => q !== car && q !== o && Math.abs(q.s - at) < 14 && this.stands(q) && Math.abs(q.d - d) < this.berth(q) + 0.1)) continue;
        // After every second failed attempt it is the other side's turn.
        const other = kept !== 0 && side !== kept ? (this.tries % 2 === 1 && this.tries > 1 ? -9 : 4) : 0;
        const cost = effort * Math.max(0, side * (d - here)) + 5 * tight + other;
        if (cost >= best) continue;
        best = cost;
        this.side = side;
        this.brink = d;
      }
    }
    if (best === Infinity) this.hurdle = null;
  }

  /** Metres by which the road is too narrow for a side step. */
  private cut(s: number, lane: number): number {
    const d = this.line.offsetAt(s) + lane;
    return Math.abs(d - this.line.clampOffset(s, d, this.verge));
  }

  /** Cost of meeting another car when driving `lane` metres beside the racing line. */
  private risk(o: VehiclePhysics, lane: number, v: number, margin: number): number {
    const { car, line } = this;
    const gap = o.s - car.s;
    if (gap < -12 || this.passesOver(o)) return 0;
    // The time during which the two are side by side; the faster they come together, the earlier it counts.
    const closing = v - o.roadSpeed;
    const horizon = 2.1 + 0.03 * Math.max(0, closing);
    const pace = Math.abs(closing) < 0.5 ? 0.5 : closing;
    const clear = CLEAR + longer(car, o);
    const from = Math.max(0, Math.min((gap - clear) / pace, (gap + clear) / pace));
    const to = Math.min(horizon, Math.max((gap - clear) / pace, (gap + clear) / pace));
    if (from >= to) return 0;
    // Rushing past somebody takes more room than creeping past.
    const room = margin + girth(car, o) + 0.02 * Math.max(0, closing);
    const beside = o.d - line.offsetAt(o.s);
    let cost = 0;
    for (let i = 0; i < 4; i++) {
      const t = from + ((to - from) * i) / 3;
      const s = car.s + v * t;
      const mine = this.passing(s, t, lane);
      // Whoever races follows the line at some distance, whoever does not stays where he is.
      const so = o.s + o.roadSpeed * t;
      const his = o.roadSpeed > 12 ? line.clampOffset(so, line.offsetAt(so) + beside) : o.d;
      const free = Math.abs(mine - his);
      if (free < room) cost += ((room - free) / room) * (Math.abs(so - s) < 5.2 ? 9 : 4) * (1.4 - (1.05 * t) / horizon);
    }
    // Not through a car that is alongside.
    if (Math.abs(gap) < 5.5 && (o.d - car.d) * (lane - this.shift) > 0 && Math.abs(lane - this.shift) > Math.abs(o.d - car.d) - room) cost += 8;
    return cost;
  }

  /** A defensive driver leans towards the side a faster car is coming from, but leaves it its room once alongside. */
  private cover(cars: readonly Vehicle[], v: number): number {
    const { car, personality } = this;
    if (personality.defence < 0.35) return 0;
    for (const other of cars) {
      const o = other.physics;
      const behind = car.s - o.s;
      if (other === this.vehicle || behind < 6.5 || behind > 24 || o.roadSpeed < v - 0.5) continue;
      return clamp(o.d - car.d, -1.6, 1.6) * personality.defence;
    }
    return 0;
  }

  // --- Trouble ---------------------------------------------------------------------------------------------------

  /**
   * Turns a car that faces the wrong way and backs out of a jam: forwards and backwards with the wheel on the stops,
   * changing direction wherever the road ends. Returns true while busy.
   */
  private recover(dt: number): boolean {
    const { car, out, path } = this;
    const { s, d, speed, roadAngle: angle } = car;
    if (this.clock < 3 || s > path.def.length) return false;
    if (this.gear === 0) {
      this.stuck = speed > 2.2 ? 0 : this.stuck + dt;
      const jammed = this.stuck > 0.9;
      const astray = Math.abs(angle) > 1.25 && car.roadSpeed < 8;
      if (!jammed && !astray) return false;
      this.gear = jammed ? -1 : 1;
      this.leg = 0;
      // The short way round, or through the middle of the road when both are equally long.
      this.round = Math.abs(angle) > 2.4 ? (d > 0 ? -1 : 1) : angle > 0 ? -1 : 1;
      // Out of a jam with the nose towards the free side.
      const way = this.hurdle ? 2 * this.side : this.goal - this.shift;
      this.lean = 0.35 * (Math.abs(way) > 1 ? -Math.sign(way) : d > 0 ? 1 : -1);
      if (this.hurdle) this.tries++;
    }
    this.leg += dt;
    const straight = Math.abs(angle) < 0.5;
    if (this.gear > 0 && straight) {
      this.gear = this.stuck = 0;
      this.rejoin();
      return false;
    }
    // Room for the end of the car that goes first, a moment from now.
    const tip = d - this.gear * Math.sin(angle) * (car.halfLength + 0.35 * speed);
    const room = car.halfAt(s, tip) + path.def.shoulder - Math.abs(tip);
    const halted = this.leg > 1.2 && this.gear * car.forwardSpeed < 0.6;
    // Far enough back to get round what stands there.
    const { hurdle } = this;
    const close = hurdle !== null && this.gear < 0 && this.leg < 5 && Math.abs(hurdle.s - s) < car.halfLength + this.half(hurdle) + 8;
    // Close to the wall the tail goes away from it first, or it would block the way back.
    const lean = this.gear < 0 && room < 1.6 ? -0.12 * Math.sign(tip) : this.lean;
    const outwards = -this.gear * Math.sin(angle) * Math.sign(tip) > 0;
    if (halted || (this.leg > 0.6 && room < 0.8 && outwards) || (this.leg > 1.9 && straight && !close)) {
      this.gear = -this.gear;
      this.leg = 0;
    }
    const pace = this.gear * car.forwardSpeed;
    out.throttle = this.gear > 0 && pace < 7 ? 0.9 : 0;
    out.brake = this.gear > 0 ? (pace > 10 ? 1 : 0) : pace < 6 ? 1 : 0;
    out.steer = -this.gear * (Math.abs(angle) > 0.9 ? this.round : clamp(3 * (lean - angle), -1, 1));
    return true;
  }
}
