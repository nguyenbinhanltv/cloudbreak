import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, MeshBasicMaterial } from 'three';
import { OMEN } from '../../racing/SnowHunt';
import type { RoadPath } from '../../world/RoadPath';
import { PUFFS } from '../ParticleSystem';
import type { SnowStage } from './stage';

/** One bird: where it sat, where it wants to go, and its own way of doing it. */
interface Bird {
  x: number;
  y: number;
  z: number;
  /** Its way over the ground, metres a second. */
  vx: number;
  vz: number;
  /** Metres it gains before it glides. */
  climb: number;
  /** Seconds until it has noticed. */
  waits: number;
  /** Wing beats a second, and where in the beat it begins. */
  beat: number;
  phase: number;
  size: number;
}

/** Seconds until the last one is out of sight, and for which powder runs down the wall. */
const FLIGHT = 7;
const POWDER = 2.4;
/** Body: nose and tail. Each wing: root, joint and tip. */
const CORNERS = 13;
const FACES = [0, 1, 2, ...[3, 8].flatMap((w) => [w, w + 1, w + 2, w + 1, w + 3, w + 2, w + 2, w + 3, w + 4])];
/** Larger than life, like everything that has to be seen from a fast car. */
const SPAN = 1.05;

/**
 * What the mountain does before it lets go: the birds of the rocks around the hairpin leave all at once, across the road and
 * out over the clouds, and a little later the first snow runs down the wall. Worth nothing, and hard to miss.
 */
export class Omen {
  readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly birds: Bird[] = [];
  private flying = Infinity;
  private pouring = Infinity;
  private readonly at = { x: 0, y: 0, z: 0 };

  constructor(private readonly path: RoadPath, private readonly stage: SnowStage, private readonly count: number, private readonly heightAt: (x: number, z: number) => number) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * CORNERS * 3), 3).setUsage(DynamicDrawUsage));
    geometry.setIndex(Array.from({ length: count }, (_, i) => FACES.map((c) => i * CORNERS + c)).flat());
    const material = new MeshBasicMaterial({ color: '#16151a', side: DoubleSide });
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** `pale`: at night dark birds would be lost before a dark sky. */
  start(pale: boolean): void {
    this.mesh.material.color.set(pale ? '#8f9bb5' : '#16151a');
    this.flying = this.pouring = Infinity;
    this.mesh.visible = false;
  }

  /** The birds have heard something. */
  rouse(): void {
    const { path, at, birds, stage } = this;
    birds.length = 0;
    const rnd = (lo: number, hi: number): number => lo + Math.random() * (hi - lo);
    for (let i = 0; i < this.count; i++) {
      const s = rnd(...OMEN.rocks);
      path.toWorld(s, -(path.lookup(path.halfLeft, s) + rnd(2.5, 9)), at);
      const [x, z] = [at.x, at.z];
      const y = this.heightAt(x, z) + rnd(0.2, 2);
      // Away from the slope: across the view of those who come, out over the clouds.
      path.toWorld(OMEN.birds + rnd(10, 60), -rnd(18, 60), at);
      const far = Math.hypot(at.x - x, at.z - z);
      const speed = rnd(11, 17);
      birds.push({ x, y, z, vx: ((at.x - x) / far) * speed, vz: ((at.z - z) / far) * speed, climb: rnd(0.5, 5), waits: rnd(0, 0.9), beat: rnd(4.5, 6.5), phase: rnd(0, 6.28), size: SPAN * rnd(0.8, 1.2) });
      // What lay on the branches comes down.
      const n = stage.puffs.next;
      Object.assign(n, { x, y, z, vx: rnd(-1.5, 1.5), vy: rnd(0, 1.5), vz: rnd(-1.5, 1.5), size: rnd(0.4, 0.9), opacity: 0.6, age: 0, scale: rnd(1, 1.8), ground: y - 6, slopeX: 0, slopeZ: 0 });
      stage.puffs.emit(PUFFS.powder);
    }
    this.flying = 0;
    this.mesh.visible = true;
  }

  /** Something has broken, far up. */
  crack(): void {
    this.pouring = 0;
  }

  update(dt: number): void {
    if (this.flying < FLIGHT) {
      this.flying += dt;
      this.fly();
      this.mesh.visible = this.flying < FLIGHT;
    }
    if (this.pouring < POWDER && dt > 0) {
      this.pour(dt);
      this.pouring += dt;
    }
  }

  private fly(): void {
    const { position } = this.mesh.geometry.attributes;
    for (const [i, b] of this.birds.entries()) {
      const t = Math.max(0, this.flying - b.waits);
      // It beats hard to get up, and slower once it is fast.
      const gone = t - 0.7 * (1 - Math.exp(-t / 0.7));
      const speed = Math.hypot(b.vx, b.vz);
      const [fx, fz] = [b.vx / speed, b.vz / speed];
      const x = b.x + b.vx * gone;
      const z = b.z + b.vz * gone;
      const y = b.y + b.climb * (1 - Math.exp(-t / 1.3)) + 0.35 * Math.sin(t * 2.1 + b.phase);
      const beat = b.phase + t * b.beat * (0.75 + 0.35 * Math.exp(-t / 1.5)) * Math.PI * 2;
      const lift = t > 0 ? 0.62 * Math.sin(beat) + 0.12 : -0.5;
      const tip = t > 0 ? 0.95 * Math.sin(beat - 0.7) + 0.1 : -0.7;
      const put = (c: number, side: number, up: number, ahead: number): void => {
        position.setXYZ(i * CORNERS + c, x + b.size * (fx * ahead - fz * side), y + b.size * up, z + b.size * (fz * ahead + fx * side));
      };
      put(0, 0, 0, 0.42);
      put(1, -0.09, 0, -0.42);
      put(2, 0.09, 0, -0.42);
      for (const [c, side] of [[3, -1], [8, 1]] as const) {
        put(c, 0.04 * side, 0, 0.2);
        put(c + 1, 0.04 * side, 0, -0.14);
        put(c + 2, 0.46 * side, 0.44 * lift, 0.22);
        put(c + 3, 0.46 * side, 0.44 * lift, -0.12);
        put(c + 4, 0.95 * side, 0.44 * lift + 0.45 * tip, -0.08);
      }
    }
    position.needsUpdate = true;
  }

  /** Powder over the edge of the wall on the outside of the hairpin. */
  private pour(dt: number): void {
    const { path, stage, at } = this;
    const n = stage.puffs.next;
    const strength = Math.min(1, this.pouring * 4) * (1 - this.pouring / POWDER);
    for (let i = (190 + 110 * stage.amount) * strength * dt; i > 0; i--) {
      if (i < 1 && Math.random() > i) break;
      const s = OMEN.wall[0] + Math.random() * (OMEN.wall[1] - OMEN.wall[0]);
      const edge = path.lookup(path.halfLeft, s) + path.def.shoulder;
      // From the top of the wall, down along its face.
      path.toWorld(s, -(edge + 3.4), at);
      const top = this.heightAt(at.x, at.z);
      path.toWorld(s, -(edge + 0.4 + Math.random() * 1.4), at);
      const h = path.lookup(path.heading, s);
      const push = 0.6 + Math.random() * 1.8;
      Object.assign(n, {
        x: at.x, y: Math.max(at.y + 3, top) - Math.random() * 1.6, z: at.z, vx: Math.cos(h) * push, vy: -0.5 - Math.random(), vz: -Math.sin(h) * push,
        size: 0.5 + Math.random() * 0.7, opacity: 0.8, age: 0, scale: 1 + Math.random() * 0.8, ground: at.y, slopeX: 0, slopeZ: 0,
      });
      stage.puffs.emit(PUFFS.powder);
    }
  }

  showAll(at: { x: number; y: number; z: number }): void {
    const { position } = this.mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) position.setXYZ(i, at.x + (i % 3) * 0.1, at.y, at.z + (i % 2) * 0.1);
    position.needsUpdate = true;
    this.mesh.visible = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
