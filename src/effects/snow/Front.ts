import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, type Material } from 'three';
import type { Avalanche } from '../../racing/SnowHunt';
import { motion } from '../../ui/motion';
import type { RoadPath } from '../../world/RoadPath';
import { PUFFS } from '../ParticleSystem';
import { mixRgb, snowMaterial, WHITE } from './shapes';
import type { SnowStage } from './stage';

const COLS = 27;
const ROWS = 17;
/** Metres across and along that the wall of snow takes up. */
const WIDTH = 25;
const LENGTH = 26;
const SHADE = [0.38, 0.47, 0.62] as const;

/** The avalanche that comes down the road: a rolling wall of snow with a cloud of powder over it. */
export class Front {
  readonly mesh: Mesh<BufferGeometry>;
  private roll = 0;
  /** 0..1 how far it has fallen back, once it has lost the car. */
  private sunk = 0;
  private readonly at = { x: 0, y: 0, z: 0 };

  constructor(private readonly path: RoadPath, private readonly stage: SnowStage) {
    const g = new BufferGeometry();
    for (const name of ['position', 'normal', 'color']) g.setAttribute(name, new BufferAttribute(new Float32Array(COLS * ROWS * 3), 3).setUsage(DynamicDrawUsage));
    const index: number[] = [];
    for (let r = 0; r < ROWS - 1; r++) {
      for (let c = 0; c < COLS - 1; c++) {
        const a = r * COLS + c;
        index.push(a, a + COLS, a + 1, a + 1, a + COLS, a + COLS + 1);
      }
    }
    g.setIndex(index);
    this.mesh = new Mesh(g, snowMaterial());
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
  }

  start(): void {
    this.mesh.visible = false;
    this.sunk = 0;
  }

  /** `eye`: station of the camera. Whoever is under the snow sees white and not the inside of a mesh. `dying`: it has lost the car and comes to rest. */
  update(dt: number, a: Avalanche, eye: number, danger: number, dying: boolean, player: { s: number; d: number; speed: number }): void {
    const moving = a.phase === 'chasing' || a.phase === 'buried' || dying;
    this.sunk = dying ? Math.min(1, this.sunk + dt / 1.5) : 0;
    this.mesh.visible = moving && a.s < eye - 1;
    if (!moving) return;
    this.roll += dt * a.speed;
    if (this.mesh.visible) this.build(a.s);
    if (dt <= 0) return;
    this.cloud(dt, a);
    if (danger > 0.35 && a.phase === 'chasing') this.blast(dt, danger, player);
  }

  private build(front: number): void {
    const { path, at, roll } = this;
    const left = 1 - 0.72 * this.sunk * this.sunk * (3 - 2 * this.sunk);
    const { position, color } = this.mesh.geometry.attributes;
    for (let r = 0; r < ROWS; r++) {
      const back = (r / (ROWS - 1)) ** 1.6;
      for (let c = 0; c < COLS; c++) {
        const u = (c / (COLS - 1)) * 2 - 1;
        const d = u * (WIDTH / 2);
        // Tongues run ahead of the wall, others follow.
        const ahead = 2.4 * Math.sin(u * 7 + roll * 0.11) + 1.3 * Math.sin(u * 15 - roll * 0.19);
        const s = Math.max(path.sMin + 1, front + ahead * (1 - back) - back * LENGTH);
        path.toWorld(s, d, at);
        const lumps = Math.sin(c * 1.3 + roll * 0.23) * Math.sin(back * 19 - roll * 0.31) + 0.6 * Math.sin(c * 2.9 - roll * 0.17 + back * 31);
        const rise = Math.sqrt(1 - (1 - Math.min(1, back * 3.2)) ** 2);
        const height = rise * left * (3.4 + 2.2 * back + 0.75 * lumps + 1.4 * u * u);
        position.setXYZ(r * COLS + c, at.x, at.y + height - 0.1, at.z);
        color.setXYZ(r * COLS + c, ...mixRgb(SHADE, WHITE, Math.min(1, 0.2 + height * 0.2 + 0.18 * lumps)));
      }
    }
    position.needsUpdate = color.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }

  private cloud(dt: number, a: Avalanche): void {
    const { path, stage, at } = this;
    const n = stage.puffs.next;
    const heading = path.lookup(path.heading, a.s);
    const [fx, fz] = [-Math.sin(heading), -Math.cos(heading)];
    for (let i = (34 + 46 * stage.amount) * dt; i > 0; i--) {
      if (i < 1 && Math.random() > i) break;
      const back = Math.random() ** 1.6;
      path.toWorld(Math.max(path.sMin + 1, a.s + 1.5 - back * 16), (Math.random() - 0.5) * WIDTH * 0.95, at);
      n.x = at.x;
      n.y = at.y + 1 + Math.random() * (2 + 5 * back);
      n.z = at.z;
      const v = a.speed * (0.85 + Math.random() * 0.35);
      n.vx = fx * v + (Math.random() - 0.5) * 5;
      n.vz = fz * v + (Math.random() - 0.5) * 5;
      // What the wall loses goes up as powder.
      n.vy = (1.5 + Math.random() * 4) * (1 + 0.8 * this.sunk);
      n.size = 1.7 + Math.random() * 1.8;
      n.opacity = 0.7;
      n.age = 0;
      n.scale = 0.85 + Math.random() * 0.5;
      n.ground = at.y;
      n.slopeX = n.slopeZ = 0;
      stage.puffs.emit(PUFFS.avalanche);
    }
  }

  /** The wind that runs ahead of it: powder overtakes the car on both sides. */
  private blast(dt: number, danger: number, { s, d, speed }: { s: number; d: number; speed: number }): void {
    const { path, stage, at } = this;
    const n = stage.puffs.next;
    const heading = path.lookup(path.heading, s);
    const [fx, fz] = [-Math.sin(heading), -Math.cos(heading)];
    for (let i = (26 + 34 * stage.amount) * (danger - 0.35) * dt; i > 0; i--) {
      if (i < 1 && Math.random() > i) break;
      const side = Math.random() < 0.5 ? -1 : 1;
      const right = path.lookup(side > 0 ? path.halfRight : path.halfLeft, s) + 0.8;
      const out = side * (Math.random() < 0.7 ? right * (0.8 + 0.35 * Math.random()) : Math.max(3, right * 0.6));
      if (Math.abs(out - d) < 2.2) continue;
      path.toWorld(s - 7 - Math.random() * 5, out, at);
      const v = speed + 9 + Math.random() * 10;
      n.x = at.x;
      n.y = at.y + 0.4 + Math.random() * 1.3;
      n.z = at.z;
      n.vx = fx * v;
      n.vz = fz * v;
      n.vy = 0.4 + Math.random();
      n.size = 0.4 + Math.random() * 0.6;
      n.opacity = 0.34 + 0.24 * danger;
      n.age = 0;
      n.scale = 1.1;
      n.ground = at.y;
      n.slopeX = n.slopeZ = 0;
      stage.puffs.emit(PUFFS.gust);
    }
  }

  /** It gives up: the wind it pushed ahead of it goes past the car on both sides and over the roof. */
  release({ s, d, speed }: { s: number; d: number; speed: number }, close: boolean): void {
    const { path, stage, at } = this;
    const n = stage.puffs.next;
    const heading = path.lookup(path.heading, s);
    const [fx, fz] = [-Math.sin(heading), -Math.cos(heading)];
    for (let i = Math.round((motion.reduced ? 20 : close ? 54 : 34) * (0.45 + 0.55 * stage.amount)); i > 0; i--) {
      // An arch round the car, open where the driver looks.
      const turn = Math.PI * (Math.random() < 0.8 ? (Math.random() < 0.5 ? 0.02 + 0.2 * Math.random() : 0.98 - 0.2 * Math.random()) : 0.25 + 0.5 * Math.random());
      const reach = 3.9 + Math.random() * 2.6;
      path.toWorld(Math.max(path.sMin + 1, s - 2 - Math.random() * 11), d + reach * Math.cos(turn), at);
      const v = speed + 13 + Math.random() * 20;
      Object.assign(n, {
        x: at.x, y: at.y + 0.5 + 0.95 * reach * Math.sin(turn), z: at.z, vx: fx * v + (Math.random() - 0.5) * 3, vy: 0.6 + Math.random() * 1.6, vz: fz * v + (Math.random() - 0.5) * 3,
        size: 0.8 + Math.random() * 1.1, opacity: close ? 0.95 : 0.7, age: 0, scale: 1.5 + Math.random() * 0.6, ground: at.y, slopeX: 0, slopeZ: 0,
      });
      stage.puffs.emit(PUFFS.gust);
    }
  }

  /** The cloud closes over the car. */
  bury(x: number, y: number, z: number): void {
    const n = this.stage.puffs.next;
    for (let i = 0; i < 26; i++) {
      n.x = x + (Math.random() - 0.5) * 8;
      n.y = y + Math.random() * 3;
      n.z = z + (Math.random() - 0.5) * 8;
      n.vx = (Math.random() - 0.5) * 6;
      n.vy = 1 + Math.random() * 4;
      n.vz = (Math.random() - 0.5) * 6;
      n.size = 1 + Math.random();
      n.opacity = 0.8;
      n.age = 0;
      n.scale = 1;
      n.ground = y;
      n.slopeX = n.slopeZ = 0;
      this.stage.puffs.emit(PUFFS.avalanche);
    }
  }

  /** Snow slides off the car: to one side, or all of it at once. */
  shake({ position: at, s }: { position: { x: number; y: number; z: number }; s: number }, side: number, free: boolean): void {
    const n = this.stage.puffs.next;
    const heading = this.path.lookup(this.path.heading, s);
    const [rx, rz] = [Math.cos(heading), -Math.sin(heading)];
    for (let i = Math.round((free ? 20 : 9) * (0.6 + 0.4 * this.stage.amount)); i > 0; i--) {
      const out = free ? (i % 2 ? 1 : -1) : side;
      const along = (Math.random() - 0.5) * 4;
      const push = out * (2 + Math.random() * 4);
      Object.assign(n, {
        x: at.x + rx * out * 0.8 + rz * along, y: at.y + 0.6 + Math.random() * 0.7, z: at.z + rz * out * 0.8 - rx * along, vx: rx * push, vy: 1.2 + Math.random() * 2.4, vz: rz * push,
        size: 0.4 + Math.random() * 0.6, opacity: 0.85, age: 0, scale: 1 + Math.random() * 0.6, ground: at.y, slopeX: 0, slopeZ: 0,
      });
      this.stage.puffs.emit(PUFFS.powder);
    }
  }

  showAll(at: { x: number; y: number; z: number }): void {
    const { position } = this.mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) position.setXYZ(i, at.x + (i % COLS) * 0.02, at.y, at.z + Math.floor(i / COLS) * 0.02);
    position.needsUpdate = true;
    this.mesh.visible = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as Material).dispose();
  }
}
