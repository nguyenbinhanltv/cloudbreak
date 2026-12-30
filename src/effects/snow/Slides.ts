import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, InstancedMesh, Mesh, Object3D, type Material } from 'three';
import { SLIDE_HALF, SLIDE_TIME, slideEdge, slideReach, type Slide } from '../../racing/SnowHunt';
import { createRandom } from '../../world/road/noise';
import type { RoadPath } from '../../world/RoadPath';
import { PUFFS } from '../ParticleSystem';
import { clodShape, mixRgb, snowMaterial, WHITE } from './shapes';
import type { SnowStage } from './stage';

/** Corners across the road and along it. */
const COLS = 15;
const ROWS = 19;
/** Metres beyond the road up to which the snow is piled: into the wall or the bank that stands there. */
const BEHIND = 1.5;
/** Clods that a slide pushes before it and carries on its back. */
const CLODS = 30;
const SHADE = [0.46, 0.56, 0.72] as const;

interface Tongue {
  mesh: Mesh<BufferGeometry>;
  /** How high each corner lies, 0..1, and how far the edge runs ahead or stays behind there. */
  lumps: Float32Array;
  edge: Float32Array;
  /** Where each clod lies, along the road -1..1 and up from the edge 0..1, its size and how it is turned. */
  clods: { v: number; u: number; size: number; turn: number }[];
  /** Age it was last built for. */
  built: number;
}

/** Tongues of snow that come down from the mountain and block a part of the road. */
export class Slides {
  readonly group = new Group();
  private readonly material: Material = snowMaterial();
  private readonly tongues: Tongue[] = [];
  private readonly clods: InstancedMesh;
  private readonly dummy = new Object3D();
  private slides: readonly Slide[] = [];
  private readonly spot = { x: 0, y: 0, z: 0 };

  constructor(private readonly path: RoadPath, private readonly stage: SnowStage, count: number) {
    this.clods = new InstancedMesh(clodShape(), this.material, count * CLODS);
    this.clods.frustumCulled = false;
    this.clods.castShadow = this.clods.receiveShadow = true;
    this.group.add(this.clods);
    for (let i = 0; i < count; i++) {
      const g = new BufferGeometry();
      for (const name of ['position', 'normal', 'color']) g.setAttribute(name, new BufferAttribute(new Float32Array(COLS * ROWS * 3), 3).setUsage(DynamicDrawUsage));
      const index: number[] = [];
      for (let r = 0; r < ROWS - 1; r++) {
        for (let c = 0; c < COLS - 1; c++) {
          const a = r * COLS + c;
          index.push(a, a + 1, a + COLS, a + 1, a + COLS + 1, a + COLS);
        }
      }
      g.setIndex(index);
      const mesh = new Mesh(g, this.material);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.group.add(mesh);
      const random = createRandom(500 + i * 13);
      const p = Array.from({ length: 8 }, () => random() * 7);
      const lumps = new Float32Array(COLS * ROWS);
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const n = Math.sin(r * 1.1 + p[0]) * Math.sin(c * 0.9 + p[1]) + 0.7 * Math.sin(r * 2.3 + c * 1.7 + p[2]) + 0.6 * (random() - 0.5) * 2;
          lumps[r * COLS + c] = 0.72 + 0.17 * n;
        }
      }
      const edge = Float32Array.from({ length: ROWS }, (_, r) => 0.55 * Math.sin(r * 0.8 + p[3]) + 0.35 * Math.sin(r * 1.9 + p[4]));
      const clods = Array.from({ length: CLODS }, (_, k) => ({
        v: (random() * 2 - 1) * 0.92, u: k % 3 ? -0.03 + random() * 0.09 : random() * 0.8, size: 0.1 + 0.34 * random() ** 2.2, turn: random() * 7,
      }));
      this.tongues.push({ mesh, lumps, edge, clods, built: -1 });
    }
  }

  start(slides: readonly Slide[]): void {
    this.slides = slides;
    for (const t of this.tongues) {
      t.mesh.visible = false;
      t.built = -1;
    }
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < this.clods.count; i++) this.clods.setMatrixAt(i, this.dummy.matrix);
    this.clods.instanceMatrix.needsUpdate = true;
  }

  update(dt: number, s: number): void {
    for (const [i, slide] of this.slides.entries()) {
      const tongue = this.tongues[i];
      if (!tongue) continue;
      const near = slide.age >= 0 && Math.abs(slide.s - s) < 240;
      tongue.mesh.visible = near;
      if (!near) continue;
      if (tongue.built < SLIDE_TIME) this.build(tongue, slide, i);
      if (slide.age < SLIDE_TIME && dt > 0) this.dust(slide, dt);
    }
  }

  private build(tongue: Tongue, slide: Slide, at: number): void {
    tongue.built = slide.age;
    const { position, color } = tongue.mesh.geometry.attributes;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        // Closer columns at the front, where it is round.
        const height = this.lie(tongue, slide, (r / (ROWS - 1)) * 2 - 1, (c / (COLS - 1)) ** 1.5);
        position.setXYZ(r * COLS + c, this.spot.x, this.spot.y - 0.04, this.spot.z);
        color.setXYZ(r * COLS + c, ...mixRgb(SHADE, WHITE, Math.min(1, 0.3 + height * 1.1)));
      }
    }
    position.needsUpdate = color.needsUpdate = true;
    tongue.mesh.geometry.computeVertexNormals();

    const { dummy, clods, spot } = this;
    for (const [k, { v, u, size, turn }] of tongue.clods.entries()) {
      this.lie(tongue, slide, v, u);
      dummy.position.set(spot.x, spot.y + size * 0.25, spot.z);
      // They tumble as long as the snow moves.
      dummy.rotation.set(turn + slideReach(slide.age) * 9 * (1 - u), turn * 2, 0);
      dummy.scale.setScalar(size);
      dummy.updateMatrix();
      clods.setMatrixAt(at * CLODS + k, dummy.matrix);
    }
    clods.instanceMatrix.needsUpdate = true;
  }

  /** Puts `spot` on the snow of a slide: `v` along the road -1..1, `u` from its edge 0 to the mountain 1. Returns its depth there. */
  private lie(tongue: Tongue, slide: Slide, v: number, u: number): number {
    const { path, spot } = this;
    const right = path.lookup(path.halfRight, slide.s) + path.def.shoulder;
    const outer = right + BEHIND;
    const front = slideEdge(path, slide);
    const s = slide.s + v * (SLIDE_HALF + 0.8);
    const row = ((v + 1) / 2) * (ROWS - 1);
    const r = Math.min(ROWS - 2, Math.max(0, Math.floor(row)));
    const c = Math.min(COLS - 1, Math.max(0, Math.round(Math.max(0, u) ** (1 / 1.5) * (COLS - 1))));
    // Round in plan: the tip is in the middle.
    const tip = front + tongue.edge[r] + (tongue.edge[r + 1] - tongue.edge[r]) * (row - r) + (outer - front) * 0.9 * Math.abs(v) ** 4;
    const d = tip + (outer - tip) * u;
    const side = Math.sqrt(Math.max(0, 1 - Math.abs(v) ** 3));
    const rise = Math.sqrt(1 - (1 - Math.min(1, Math.max(0, u) * 4.5)) ** 2);
    const height = side * rise * (0.62 + 1.5 * Math.max(0, u) ** 1.6) * tongue.lumps[r * COLS + c];
    path.toWorld(s, d, spot);
    spot.y = path.surfaceY(s, Math.min(d, right)) + height;
    return height;
  }

  /** Snow boils up at the edge while it moves, and comes down over the wall behind it. */
  private dust(slide: Slide, dt: number): void {
    const { path, stage } = this;
    const n = stage.puffs.next;
    const strength = 1 - slide.age / SLIDE_TIME;
    const rate = (90 + 130 * stage.amount) * strength;
    const heading = path.lookup(path.heading, slide.s);
    const [rx, rz] = [Math.cos(heading), -Math.sin(heading)];
    const at = { x: 0, y: 0, z: 0 };
    const front = slideEdge(path, slide);
    const right = path.lookup(path.halfRight, slide.s) + path.def.shoulder;
    for (let i = rate * dt; i > 0; i--) {
      if (i < 1 && Math.random() > i) break;
      const wall = Math.random() < 0.4;
      const s = slide.s + (Math.random() - 0.5) * 2 * SLIDE_HALF;
      const d = wall ? right + Math.random() * 2 : front + Math.random() * 1.6;
      path.toWorld(s, d, at);
      const push = wall ? 5 : 3 + 7 * strength;
      n.x = at.x;
      n.y = at.y + (wall ? 1.5 + Math.random() * 3.5 : 0.3 + Math.random() * 0.7);
      n.z = at.z;
      n.vx = -rx * push * (0.6 + Math.random() * 0.8);
      n.vz = -rz * push * (0.6 + Math.random() * 0.8);
      n.vy = wall ? -1 : 1 + Math.random() * 2.5;
      n.size = 0.5 + Math.random() * 0.6;
      n.opacity = 0.62;
      n.age = 0;
      n.scale = 1 + Math.random() * 0.8;
      n.ground = path.surfaceY(s, Math.min(d, right));
      n.slopeX = n.slopeZ = 0;
      stage.puffs.emit(PUFFS.powder);
    }
  }

  showAll(at: { x: number; y: number; z: number }): void {
    const [{ mesh }] = this.tongues;
    const { position } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) position.setXYZ(i, at.x + (i % COLS) * 0.02, at.y, at.z + Math.floor(i / COLS) * 0.02);
    position.needsUpdate = true;
    mesh.visible = true;
    this.dummy.position.set(at.x, at.y, at.z);
    this.dummy.scale.setScalar(0.1);
    this.dummy.updateMatrix();
    this.clods.setMatrixAt(0, this.dummy.matrix);
    this.clods.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const { mesh } of this.tongues) mesh.geometry.dispose();
    this.clods.geometry.dispose();
    this.clods.dispose();
    this.material.dispose();
  }
}
