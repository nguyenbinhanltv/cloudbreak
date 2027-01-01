import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { VehicleTelemetry } from '../../core/types';
import { DRAGON, type Course, type DragonRun } from '../../racing/dragon';
import type { RoadPath } from '../../world/RoadPath';
import { smooth } from '../../world/road/noise';
import type { InstancedLayer } from '../fx-common';
import { PUFFS, type PuffKind } from '../ParticleSystem';
import type { Dragon } from './Dragon';
import type { Heaps } from './Heaps';
import { moteLayer } from './Prints';
import { mixRgb, paint } from './shapes';
import type { SnowStage } from './stage';

/** A place at which its way goes through the snow. */
interface Hole {
  /** Metres along the way. */
  u: number;
  x: number;
  y: number;
  z: number;
}

/** Metres over the road at which the scale hangs, and seconds until it has come down there. */
const FLOAT = 1.35;
const FALLS = 1.9;
/** Metres its head stays behind the middle of the car. */
const CLEAR = 15;
/** Sparks round it. */
const SPARKS = 14;

/** A scale of ice, a metre high: a shield with a keel, pointed below. */
function scaleShape(): BufferGeometry {
  const position: number[] = [];
  const index: number[] = [];
  const [rows, across] = [10, 8];
  for (let i = 0; i <= rows; i++) {
    const v = i / rows;
    const half = 0.4 * Math.sin(Math.PI * Math.min(1, 0.16 + 0.84 * v)) ** 0.7 * (1 - 0.25 * v);
    for (let k = 0; k <= across; k++) {
      const u = (k / across) * 2 - 1;
      position.push(u * half, 0.55 - 1.1 * v, 0.17 * (1 - u * u) * Math.sin(Math.PI * (0.15 + 0.75 * v)) + 0.05 * Math.max(0, 1 - Math.abs(u) * 5));
      if (i === rows || k === across) continue;
      const p = i * (across + 1) + k;
      index.push(p, p + across + 1, p + 1, p + 1, p + across + 1, p + across + 2);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return paint(g, (at) => mixRgb([0.1, 0.36, 0.52], [0.62, 0.9, 1], smooth(0.1, 0.42, Math.hypot(at.x * 1.2, at.y * 0.55))));
}

/** Shows what the rules in src/racing/dragon.ts say: the dragon on its way, the powder where it comes out of the snow, and the scale it leaves. */
export class DragonShow {
  readonly group = new Group();
  private readonly scale: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly motes: InstancedLayer;
  private run: DragonRun | null = null;
  private course: Course | null = null;
  private holes: Hole[] = [];
  private clock = 0;
  /** Seconds since it let go of the scale. */
  private since = 0;
  private readonly from = new Vector3();
  private readonly spot = { x: 0, y: 0, z: 0 };
  private readonly next = { x: 0, y: 0, z: 0 };
  /** 0..1 how far its head has come out of the avalanche. */
  private out = 0;

  constructor(
    private readonly path: RoadPath,
    private readonly stage: SnowStage,
    private readonly heaps: Heaps,
    /** Null when its model did not arrive. The scale is there all the same. */
    private readonly dragon: Dragon | null,
    private readonly heightAt: (x: number, z: number) => number,
    /** There is a mirror, in which one sees it behind the car. */
    private readonly mirror: boolean,
  ) {
    this.scale = new Mesh(scaleShape(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.16, side: DoubleSide, emissive: '#5fd0ff', emissiveIntensity: 0.55 }));
    this.scale.material.userData.snowless = true;
    this.scale.castShadow = true;
    this.scale.visible = false;
    this.motes = moteLayer('scale-motes', stage.uniforms, SPARKS + 1);
    if (dragon) this.group.add(dragon.group);
    this.group.add(this.scale, this.motes.mesh);
  }

  /** `night`: 0 by day, 1 when it is dark all round. */
  start(run: DragonRun | null, night: number): void {
    this.run = run;
    this.course = null;
    this.holes.length = 0;
    this.out = this.since = 0;
    this.dragon?.hide();
    this.dragon?.light(0.25 + 0.5 * night, 3 + 2 * night);
    this.scale.visible = false;
    this.scale.material.emissiveIntensity = 0.55 + 0.5 * night;
    this.motes.commit(0);
  }

  update(dt: number, front: number, player: VehicleTelemetry): void {
    const { run, dragon } = this;
    if (!run) return;
    this.clock += dt;
    if (run.act === 'hunts') this.hunt(dt, front, player.s);
    else if (run.act === 'sleeps') {
      this.course = null;
      this.out = 0;
      dragon?.hide();
    } else this.travel(dt, run, player);
    this.float(dt, run);
  }

  /** Along its way: the body goes where the head has been. */
  private travel(dt: number, run: DragonRun, player: VehicleTelemetry): void {
    const { dragon, clock } = this;
    const { course, head, speed } = run;
    if (course !== this.course) {
      this.course = course;
      this.holes = this.through(course, run.act === 'leaves');
    }
    const from = head - speed * dt;
    for (const hole of this.holes) {
      if (from < hole.u && head >= hole.u) this.burst(hole, run.act !== 'swims');
      else if (head > hole.u && head - DRAGON.length < hole.u) this.plough(dt, hole, speed, run.act === 'swims');
    }
    if (run.act === 'leaps') this.shed(dt, run);
    if (!dragon) return;
    dragon.group.visible = true;
    // A living body never lies quite still on its way.
    dragon.follow((back, at) => {
      course.spot(head - back, at);
      course.spot(head - back + 1, this.next);
      const [dx, dz] = [this.next.x - at.x, this.next.z - at.z];
      const sway = (0.55 * Math.sin(back * 0.23 - clock * 5) * Math.min(1, Math.max(0, back) / 12)) / (Math.hypot(dx, dz) + 0.2);
      at.x -= dz * sway;
      at.z += dx * sway;
    }, run.act === 'leaps' && run.passed === null ? player.position : null);
  }

  /** Within the avalanche: only its head comes out of the wall, and never so near that the camera behind the car sees its antlers. */
  private hunt(dt: number, front: number, car: number): void {
    const { dragon, path, clock } = this;
    this.course = null;
    if (!dragon || !this.mirror) return;
    this.out = Math.min(1, this.out + dt / 1.6);
    const s = Math.min(front - 5 + 6.5 * smooth(0, 1, this.out) + 0.7 * Math.sin(clock * 2.1), car - CLEAR);
    dragon.group.visible = true;
    dragon.follow((back, at) => {
      path.toWorld(Math.max(path.sMin + 1, s - back), (1.5 * Math.sin(clock * 1.3 - back * 0.12)) + 0.02 * back, at);
      at.y += 4.9 + 0.45 * Math.sin(clock * 3.4 - back * 0.3) - 0.12 * Math.max(0, back);
    }, null);
  }

  /** Where a way goes into the snow and out of it. */
  private through(course: Course, high: boolean): Hole[] {
    const holes: Hole[] = [];
    if (high) return holes;
    const at = { x: 0, y: 0, z: 0 };
    let under = true;
    for (let u = 0; u < course.length; u += 0.7) {
      course.spot(u, at);
      const ground = this.heightAt(at.x, at.z);
      if (at.y < ground !== under) {
        under = !under;
        holes.push({ u, x: at.x, y: ground, z: at.z });
      }
    }
    return holes;
  }

  private puff(kind: PuffKind, x: number, y: number, z: number, wide: number, up: number, size: number, opacity: number, ground: number): void {
    const n = this.stage.puffs.next;
    const turn = Math.random() * Math.PI * 2;
    const reach = 0.5 + 0.5 * Math.random();
    n.x = x + Math.cos(turn) * 1.5 * reach;
    n.y = y + Math.random() * 0.7;
    n.z = z + Math.sin(turn) * 1.5 * reach;
    n.vx = Math.cos(turn) * wide * reach;
    n.vy = up * (0.4 + 0.6 * Math.random());
    n.vz = Math.sin(turn) * wide * reach;
    n.size = size * (0.7 + 0.6 * Math.random());
    n.opacity = opacity;
    n.age = 0;
    n.scale = 0.8 + 0.5 * Math.random();
    n.ground = ground;
    n.slopeX = n.slopeZ = 0;
    this.stage.puffs.emit(kind);
  }

  /** It breaks through: clods and a cloud. */
  private burst({ x, y, z }: Hole, far: boolean): void {
    const count = Math.round((far ? 26 : 12) * (0.45 + 0.55 * this.stage.amount));
    for (let i = 0; i < count; i++) this.puff(i % 3 ? PUFFS.powder : PUFFS.avalanche, x, y, z, far ? 9 : 5, far ? 10 : 5, far ? 1.5 : 0.6, 0.75, y);
    this.heaps.toss(x, y, z, far ? 1.8 : 1);
  }

  /** As long as the body runs through it. */
  private plough(dt: number, { x, y, z }: Hole, speed: number, near: boolean): void {
    for (let i = (10 + 16 * this.stage.amount) * Math.min(1.3, speed / 26) * dt; i > 0; i--) {
      if (i < 1 && Math.random() > i) break;
      this.puff(PUFFS.powder, x, y, z, near ? 4 : 6, near ? 3.4 : 5.5, near ? 0.55 : 1.1, 0.6, y);
    }
  }

  /** What lay on its back comes down on the road. */
  private shed(dt: number, run: DragonRun): void {
    const { spot } = this;
    for (let i = (9 + 15 * this.stage.amount) * dt; i > 0; i--) {
      if (i < 1 && Math.random() > i) break;
      const back = 3 + Math.random() * (DRAGON.length - 8);
      run.course.spot(run.head - back, spot);
      const ground = this.heightAt(spot.x, spot.z);
      if (spot.y - ground < 3) continue;
      this.puff(PUFFS.powder, spot.x, spot.y - 1.6, spot.z, 1.2, -1.5, 0.5, 0.42, ground);
    }
  }

  /** The scale falls out of the sky, hangs over the road, and comes to the car. */
  private float(dt: number, { scale: at, act }: DragonRun): void {
    const { scale, motes, path, spot, from, clock } = this;
    if (!Number.isFinite(at.s)) return;
    if (this.since === 0 && act === 'leaves') {
      path.toWorld(at.s - 30, 0, spot);
      from.set(spot.x, spot.y + 17, spot.z);
    }
    this.since += dt;
    const shown = at.caught < 0;
    if (scale.visible && !shown) this.heaps.sparkle(scale.position, 0, 0, 18);
    scale.visible = shown;
    if (!shown) {
      motes.commit(0);
      return;
    }
    path.toWorld(at.s, at.d, spot);
    const down = smooth(0, 1, this.since / FALLS);
    scale.position.set(from.x + (spot.x - from.x) * down, from.y + (spot.y + FLOAT + 0.12 * Math.sin(clock * 2.4) - from.y) * down, from.z + (spot.z - from.z) * down);
    scale.rotation.set(0.16, clock * 2.2, 0.12 * Math.sin(clock * 1.7));
    scale.scale.setScalar(1.25);
    const { x, y, z } = scale.position;
    motes.data.set([x, y, z, 1.7, 0, 0.9, 1.3, 0], 0);
    for (let i = 1; i <= SPARKS; i++) {
      const a = i * 2.4 + clock * 1.1;
      const t = (clock * 0.3 + i * 0.618) % 1;
      const r = 0.55 + 0.5 * ((i * 0.37) % 1);
      motes.data.set([x + Math.cos(a) * r, y - 1 + 2.6 * t, z + Math.sin(a) * r, 0.16, 0, Math.sin(Math.PI * t), i * 1.9, 0], i * motes.stride);
    }
    motes.commit(SPARKS + 1);
  }

  showAll(at: Vector3): void {
    const { dragon, scale, motes } = this;
    if (dragon) {
      dragon.group.visible = true;
      dragon.follow((back, to) => to.set(at.x, at.y, at.z + 0.02 * back), null);
    }
    scale.visible = true;
    scale.position.copy(at);
    motes.data.set([at.x, at.y, at.z, 0.1, 0, 1, 0, 0], 0);
    motes.commit(1);
  }

  dispose(): void {
    this.dragon?.dispose();
    this.scale.geometry.dispose();
    this.scale.material.dispose();
    this.motes.dispose();
    this.group.removeFromParent();
  }
}
