import {
  BoxGeometry, ConeGeometry, Group, InstancedMesh, MeshStandardMaterial, Object3D, TorusGeometry, Vector3, type BufferGeometry, type Material,
} from 'three';
import type { PileKind } from '../../core/types';
import type { Pile } from '../../racing/SnowHunt';
import type { RoadPath } from '../../world/RoadPath';
import { PUFFS } from '../ParticleSystem';
import { GLINTS } from '../fx-glints';
import type { SnowStage } from './stage';
import { clodShape, heapShape, join, linear, lump, paint, snowMaterial } from './shapes';

/** What looks out of a heap is up to this much larger from afar, so that it can be told what it is; at 20 metres it has its own size. */
const LARGER = 0.4;
/** Metres before and behind the car within which heaps are drawn. */
const AHEAD = 260;
const BEHIND = 60;
const MOST = 40;
const CLODS = 150;
/** Seconds that what was in a heap flies through the air. */
const FLIGHT = 1.05;

const RED = linear('#c8202a');
const GOLD = linear('#f2b63c');

/** A present lying askew in the snow, one corner and the bow outside. */
function present(box: readonly [number, number, number], band: readonly [number, number, number]): BufferGeometry {
  const parts = [
    paint(new BoxGeometry(0.62, 0.52, 0.62), box),
    paint(new BoxGeometry(0.645, 0.545, 0.14), band),
    paint(new BoxGeometry(0.14, 0.545, 0.645), band),
    paint(new TorusGeometry(0.14, 0.05, 5, 12).scale(1, 0.72, 1).translate(0.15, 0.35, 0).rotateY(0.5), band),
    paint(new TorusGeometry(0.14, 0.05, 5, 12).scale(1, 0.72, 1).translate(-0.15, 0.35, 0).rotateY(0.5), band),
  ];
  return join(parts);
}

/** Splinters standing in the snow like the fingers of a hand. */
function splinters(count: number, height: number, width: number, seed: number, tint: readonly [number, number, number]): BufferGeometry {
  return join(Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2 + seed;
    const h = height * (0.62 + 0.38 * Math.abs(Math.sin(i * 2.4 + seed)));
    return paint(new ConeGeometry(width, h, 5, 1).translate(0, h / 2, 0).rotateX(0.42).rotateY(a).translate(Math.sin(a) * 0.12, 0, Math.cos(a) * 0.12), tint);
  }));
}

const stones = (): BufferGeometry => join([
  paint(lump(1, 5, 0.6).scale(0.46, 0.44, 0.4), linear('#2f2c2a')),
  paint(lump(1, 9, 0.6).scale(0.3, 0.3, 0.33).translate(0.42, -0.08, 0.16), linear('#3b3733')),
]);

interface Hint {
  shape: () => BufferGeometry;
  material: () => MeshStandardMaterial;
  /** Where it sits in a heap one metre high and wide. */
  lift: number;
  size: number;
}

const HINTS: Record<PileKind, Hint> = {
  gift: { shape: () => present(RED, GOLD), material: () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), lift: 0.6, size: 1 },
  gold: { shape: () => present(GOLD, RED), material: () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.26, metalness: 0.75, emissive: '#6a4208', emissiveIntensity: 0.5 }), lift: 0.64, size: 1.15 },
  // Both are dark by themselves: in the beam of the headlights a light tint turns as white as the snow around it.
  boost: { shape: () => splinters(5, 0.86, 0.17, 0.4, linear('#d2500a')), material: () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, emissive: '#ff6a08', emissiveIntensity: 1.3 }), lift: 0.44, size: 1 },
  ice: { shape: () => splinters(6, 0.9, 0.15, 1.3, linear('#1d6fae')), material: () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.1, emissive: '#0f5596', emissiveIntensity: 0.4, flatShading: true }), lift: 0.4, size: 1 },
  rock: { shape: stones, material: () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), lift: 0.66, size: 1 },
};
const KINDS = Object.keys(HINTS) as PileKind[];

interface Flying {
  kind: PileKind;
  at: Vector3;
  v: Vector3;
  age: number;
  turn: number;
}

interface Clod {
  at: Vector3;
  v: Vector3;
  size: number;
  ground: number;
  spin: number;
  age: number;
}

/** The heaps on the road, what looks out of them, and what is thrown about when a car goes through one. */
export class Heaps {
  readonly group = new Group();
  private readonly heaps: InstancedMesh;
  private readonly hints = {} as Record<PileKind, InstancedMesh>;
  private readonly clods: InstancedMesh;
  private readonly flying: Flying[] = [];
  private readonly loose: Clod[] = [];
  private readonly dummy = new Object3D();
  private piles: readonly Pile[] = [];

  constructor(private readonly path: RoadPath, private readonly stage: SnowStage, detail: number) {
    const add = (g: BufferGeometry, m: Material, count: number): InstancedMesh => {
      const mesh = new InstancedMesh(g, m, count);
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.count = 0;
      this.group.add(mesh);
      return mesh;
    };
    const snow = snowMaterial();
    this.heaps = add(heapShape(detail), snow, MOST);
    this.clods = add(clodShape(), snow, CLODS);
    this.clods.castShadow = false;
    for (const kind of KINDS) {
      const { shape, material } = HINTS[kind];
      this.hints[kind] = add(shape(), material(), MOST);
    }
  }

  start(piles: readonly Pile[]): void {
    this.piles = piles;
    this.flying.length = this.loose.length = 0;
  }

  /** More of them, that are not part of the snow of the day. */
  add(piles: readonly Pile[]): void {
    this.piles = [...this.piles, ...piles];
  }

  /** Snow in clods and powder, thrown up `lift` metres above the road at a place where a car went through. */
  scatter(s: number, d: number, vx: number, vz: number, lift = 0): void {
    const { path, stage } = this;
    const at = { x: 0, y: 0, z: 0 };
    path.toWorld(s, d, at);
    const ground = at.y;
    at.y += lift;
    const heading = path.lookup(path.heading, s);
    const count = Math.round(8 + 10 * stage.amount);
    for (let i = 0; i < count; i++) {
      if (this.loose.length >= CLODS) this.loose.shift();
      const side = (Math.random() - 0.5) * 2;
      this.loose.push({
        at: new Vector3(at.x + side * 0.7 * Math.cos(heading), at.y + 0.2 + Math.random() * 0.4, at.z - side * 0.7 * Math.sin(heading)),
        v: new Vector3(vx * (0.35 + Math.random() * 0.75) + side * 5.5 * Math.cos(heading), 2.5 + Math.random() * 5, vz * (0.35 + Math.random() * 0.75) - side * 5.5 * Math.sin(heading)),
        size: 0.07 + Math.random() ** 2 * 0.2, ground, spin: Math.random() * 9, age: 0,
      });
    }
    const n = stage.puffs.next;
    const puffs = Math.round(12 + 14 * stage.amount);
    for (let i = 0; i < puffs; i++) {
      const side = (Math.random() - 0.5) * 2;
      const ahead = 0.1 + Math.random() * 0.75;
      n.x = at.x + side * 0.8 * Math.cos(heading);
      n.z = at.z - side * 0.8 * Math.sin(heading);
      n.y = at.y + 0.2 + Math.random() * 0.5;
      n.vx = vx * ahead + side * 4.2 * Math.cos(heading);
      n.vz = vz * ahead - side * 4.2 * Math.sin(heading);
      n.vy = 1 + Math.random() * 3.4;
      n.size = 0.24 + Math.random() * 0.3;
      n.opacity = 0.66;
      n.age = 0;
      n.scale = 0.8 + Math.random() * 0.8;
      n.ground = ground;
      n.slopeX = n.slopeZ = 0;
      stage.puffs.emit(PUFFS.powder);
    }
  }

  /** Only clods, thrown out of the snow at any place, beside the road as well. */
  toss(x: number, y: number, z: number, wild: number): void {
    for (let i = Math.round(6 + 9 * this.stage.amount); i > 0; i--) {
      if (this.loose.length >= CLODS) this.loose.shift();
      const turn = Math.random() * Math.PI * 2;
      const push = (2 + Math.random() * 4) * wild;
      this.loose.push({
        at: new Vector3(x + Math.cos(turn) * wild, y + 0.3, z + Math.sin(turn) * wild), v: new Vector3(Math.cos(turn) * push, (3 + Math.random() * 5) * wild, Math.sin(turn) * push),
        size: (0.08 + Math.random() ** 2 * 0.26) * wild, ground: y, spin: Math.random() * 9, age: 0,
      });
    }
  }

  /** A car went through. `vx`, `vz`: its velocity. */
  burst(pile: Pile, vx: number, vz: number): void {
    this.scatter(pile.s, pile.d, vx, vz);
    const at = { x: 0, y: 0, z: 0 };
    this.path.toWorld(pile.s, pile.d, at);
    const speed = Math.hypot(vx, vz);
    if (pile.kind !== 'rock' && pile.kind !== 'ice') {
      // Up over the bonnet, a little slower than the car: it comes towards the camera and is gone.
      this.flying.push({ kind: pile.kind, at: new Vector3(at.x, at.y + 0.7, at.z), v: new Vector3(vx * 0.9, 5.2, vz * 0.9), age: 0, turn: pile.turn });
      this.sparkle(at, vx, vz, pile.kind === 'gold' ? 34 : 14);
    } else if (pile.kind === 'rock') this.flying.push({ kind: 'rock', at: new Vector3(at.x, at.y + 0.5, at.z), v: new Vector3(vx * 0.6 + (Math.random() - 0.5) * 4, 2.2 + speed * 0.05, vz * 0.6 + (Math.random() - 0.5) * 4), age: 0, turn: pile.turn });
    else this.flying.push({ kind: 'ice', at: new Vector3(at.x, at.y + 0.4, at.z), v: new Vector3(vx * 0.8, 3, vz * 0.8), age: 0, turn: pile.turn });
  }

  sparkle(at: { x: number; y: number; z: number }, vx: number, vz: number, count: number): void {
    const { glints, amount } = this.stage;
    const n = glints.next;
    for (let i = 0; i < count * (0.4 + 0.6 * amount); i++) {
      n.x = at.x;
      n.y = at.y + 0.6;
      n.z = at.z;
      n.vx = vx * 0.9 + (Math.random() - 0.5) * 7;
      n.vy = 2 + Math.random() * 6;
      n.vz = vz * 0.9 + (Math.random() - 0.5) * 7;
      n.age = 0;
      n.scale = 1 + Math.random();
      n.life = 0.9 + Math.random() * 0.5;
      n.ground = at.y;
      n.slopeX = n.slopeZ = 0;
      glints.emit(GLINTS.spark);
    }
  }

  update(dt: number, s: number, time: number): void {
    const { path, dummy, heaps, hints } = this;
    let count = 0;
    const used: Partial<Record<PileKind, number>> = {};
    const put = (kind: PileKind): void => {
      const i = used[kind] ?? 0;
      if (i >= MOST) return;
      hints[kind].setMatrixAt(i, dummy.matrix);
      used[kind] = i + 1;
    };
    for (const p of this.piles) {
      if (p.s < s - BEHIND || p.s > s + AHEAD || count >= MOST) continue;
      path.toWorld(p.s, p.d, dummy.position);
      const open = p.burst >= 0;
      // What is left behind is trampled flat.
      const settle = open ? Math.min(1, (time - p.burst) * 9) : 0;
      dummy.rotation.set(0, p.turn, 0);
      dummy.scale.set(p.size * (1 + 0.25 * settle), p.size * (1 - 0.8 * settle), p.size * (1 + 0.25 * settle));
      dummy.updateMatrix();
      heaps.setMatrixAt(count++, dummy.matrix);
      if (open || p.plain) continue;
      const { lift, size } = HINTS[p.kind];
      // Gold and embers breathe a little, so that the eye finds them.
      const alive = p.kind === 'boost' || p.kind === 'gold' ? 1 + 0.05 * Math.sin(time * 5 + p.turn) : 1;
      dummy.position.y += lift * p.size;
      dummy.rotation.set(0.34, p.turn, 0.42, 'YXZ');
      dummy.scale.setScalar(size * p.size * alive * (1 + LARGER * Math.min(1, Math.max(0, (p.s - s - 20) / 60))));
      dummy.updateMatrix();
      put(p.kind);
    }
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const f = this.flying[i];
      f.age += dt;
      if (f.age > FLIGHT) {
        this.flying.splice(i, 1);
        continue;
      }
      f.v.y -= 9.5 * dt;
      f.at.addScaledVector(f.v, dt);
      dummy.position.copy(f.at);
      dummy.rotation.set(f.age * 5, f.turn + f.age * 7, 0.4, 'YXZ');
      dummy.scale.setScalar(HINTS[f.kind].size * (f.kind === 'rock' ? 1 : 0.85) * Math.min(1, (FLIGHT - f.age) * 4));
      dummy.updateMatrix();
      put(f.kind);
    }
    heaps.count = count;
    heaps.instanceMatrix.needsUpdate = count > 0;
    for (const kind of KINDS) {
      hints[kind].count = used[kind] ?? 0;
      hints[kind].instanceMatrix.needsUpdate = hints[kind].count > 0;
    }
    this.moveClods(dt);
  }

  private moveClods(dt: number): void {
    const { loose, dummy, clods } = this;
    let count = 0;
    for (let i = loose.length - 1; i >= 0; i--) {
      const c = loose[i];
      c.age += dt;
      if (c.age > 3.2) {
        loose.splice(i, 1);
        continue;
      }
      c.v.y -= 12 * dt;
      c.at.addScaledVector(c.v, dt);
      if (c.at.y < c.ground + c.size * 0.5) {
        c.at.y = c.ground + c.size * 0.5;
        c.v.y = Math.abs(c.v.y) * 0.2;
        c.v.x *= Math.exp(-7 * dt);
        c.v.z *= Math.exp(-7 * dt);
      }
      dummy.position.copy(c.at);
      dummy.rotation.set(c.spin + c.age * 6, c.spin * 2, 0);
      dummy.scale.setScalar(c.size * Math.min(1, (3.2 - c.age) * 2));
      dummy.updateMatrix();
      clods.setMatrixAt(count++, dummy.matrix);
    }
    clods.count = count;
    clods.instanceMatrix.needsUpdate = count > 0;
  }

  /** One of everything in front of the camera, so that no shader is made during the run. */
  showAll(at: Vector3): void {
    const { dummy } = this;
    dummy.position.copy(at);
    dummy.scale.setScalar(0.3);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    for (const mesh of [this.heaps, this.clods, ...Object.values(this.hints)]) {
      mesh.count = 1;
      mesh.setMatrixAt(0, dummy.matrix);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const mesh of [this.heaps, this.clods, ...Object.values(this.hints)]) {
      mesh.geometry.dispose();
      (mesh.material as Material).dispose();
      mesh.dispose();
    }
  }
}
