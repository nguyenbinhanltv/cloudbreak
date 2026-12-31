import { BufferAttribute, BufferGeometry, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Euler, Vector3 } from 'three';
import type { Flight } from '../../racing/pheasant';
import type { RoadPath } from '../../world/RoadPath';
import { smooth } from '../../world/road/noise';
import type { InstancedLayer } from '../fx-common';
import type { Heaps } from './Heaps';
import { moteLayer } from './Prints';
import { join, linear, mixRgb, paint, tube, type Rgb, type Slice } from './shapes';
import type { SnowStage } from './stage';

/**
 * The silver pheasant of the mountain forests: white above with fine dark lines, black with a blue gloss below, a red face
 * and a long white tail. It looks along -z, its shoulders are at 0. Metres, life size.
 */
const SNOW = linear('#f3f5f8');
const LINE = linear('#5c6472');
const INK = linear('#0e1220');
const RED = linear('#d01226');
const BILL = linear('#d9d0a6');

/** Height of the spine along the body, for the line between black and white. */
const spine = (z: number): number => (z < -0.12 ? 0.02 + 0.33 * Math.min(0.24, -0.12 - z) : 0.02);

function bodyShape(): BufferGeometry {
  const trunk: Slice[] = [
    [0.03, 0.26, 0.02, 0.02], [0.015, 0.17, 0.068, 0.062], [0, 0.04, 0.1, 0.1], [0, -0.1, 0.098, 0.102], [0.035, -0.2, 0.066, 0.076], [0.07, -0.28, 0.044, 0.05],
    [0.095, -0.335, 0.043, 0.047], [0.1, -0.38, 0.032, 0.034], [0.094, -0.4, 0.016, 0.018],
  ];
  const parts = [tube(trunk, () => 0, 14, (at) => {
    const up = smooth(-0.005, 0.02, at.y - spine(at.z));
    const face = smooth(0.3, 0.315, -at.z) * smooth(0.012, 0.022, Math.abs(at.x)) * smooth(0.06, 0.075, at.y);
    const crest = smooth(0.29, 0.31, -at.z) * smooth(0.128, 0.136, at.y);
    const lines = 0.3 * smooth(0.4, 0.9, Math.sin((at.z + 0.6 * Math.abs(at.x)) * 150)) * smooth(-0.24, -0.1, at.z);
    return mixRgb(mixRgb(mixRgb(INK, mixRgb(SNOW, LINE, lines), up), RED, face), INK, crest);
  })];
  const bill: Slice[] = [[0.094, -0.39, 0.015, 0.016], [0.088, -0.425, 0.009, 0.01], [0.074, -0.445, 0.002, 0.003]];
  const crest: Slice[] = [[0.115, -0.2, 0.004, 0.004], [0.135, -0.26, 0.016, 0.01], [0.14, -0.33, 0.016, 0.01]];
  parts.push(tube(bill, () => 0, 6, () => BILL), tube(crest, () => 0, 6, () => INK));
  // The tail: the longest two in the middle and white, those beside them shorter and barred.
  for (const [side, long] of [[0, 1], [-0.45, 0.88], [0.45, 0.88], [-1, 0.66], [1, 0.66]] as const) {
    const y = -0.012 * Math.abs(side);
    const quill: Slice[] = [[-0.1 * long + y, 0.22 + 0.88 * long, 0.004, 0.002], [0.02 + y, 0.2 + 0.62 * long, 0.036, 0.005], [0.075 + y, 0.2 + 0.3 * long, 0.04, 0.006], [0.03 + y, 0.18, 0.02, 0.008]];
    parts.push(tube(quill, (t) => side * (0.16 - 0.14 * t), 8, (at) => mixRgb(SNOW, LINE, Math.abs(side) * 0.75 * smooth(0.1, 0.8, Math.sin(at.z * 105 + Math.abs(at.x) * 60)))));
  }
  // Red legs, drawn up under the tail.
  for (const side of [-1, 1]) parts.push(tube([[-0.05, 0.34, 0.006, 0.006], [-0.07, 0.24, 0.009, 0.009], [-0.07, 0.1, 0.012, 0.012]], () => side * 0.035, 6, () => RED));
  return join(parts);
}

/** The left or right wing, from the shoulder outwards along +x: short and round, as of all birds that live on the ground. */
function wingShape(): BufferGeometry {
  const [along, across] = [10, 5];
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= along; i++) {
    const u = i / along;
    const round = Math.sqrt(Math.max(0, 1 - u ** 5));
    for (let k = 0; k <= across; k++) {
      const v = k / across;
      const chord = (0.27 - 0.03 * u) * round;
      // The flight feathers stand apart a little at the end.
      const slot = k === across ? 0.028 * u * Math.sin(i * 2.6) : 0;
      position.push(0.05 + 0.5 * u, 0.045 * Math.sin(Math.PI * v) * (1 - 0.6 * u) + 0.03 * Math.sin(Math.PI * u), -0.15 + 0.1 * u * u + 0.12 * (1 - round) + chord * v + slot);
    }
    if (i === along) break;
    for (let k = 0; k < across; k++) {
      const [p, q] = [i * (across + 1) + k, (i + 1) * (across + 1) + k];
      index.push(p, p + 1, q, q, p + 1, q + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return paint(g, (at) => mixRgb(SNOW, LINE, smooth(0, 0.7, Math.sin(at.z * 120 - at.x * 26)) * (0.25 + 0.6 * smooth(0.02, 0.1, at.z)))
    // Dark along the edge and at the tips, or else it would be lost before a pale sky.
    .map((c, i) => c + (INK[i] - c) * 0.88 * Math.max(smooth(0.035, 0.075, at.z), smooth(0.4, 0.5, at.x))) as unknown as Rgb);
}

/** One of its feathers, a metre long, lying along z and bent up at both ends. */
function featherShape(): BufferGeometry {
  const position: number[] = [];
  const index: number[] = [];
  const rows = 12;
  for (let i = 0; i <= rows; i++) {
    const u = i / rows;
    const width = u < 0.16 ? 0.012 : 0.15 * Math.sin(Math.PI * Math.min(1, (u - 0.14) / 0.9)) ** 0.62;
    const y = 0.42 * (u - 0.45) ** 2;
    for (const side of [-1, 0, 1]) position.push(side * width, y + 0.05 * Math.abs(side) * width * 6, u - 0.5);
    if (i === rows) break;
    for (let k = 0; k < 2; k++) {
      const p = i * 3 + k;
      index.push(p, p + 3, p + 1, p + 1, p + 3, p + 4);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return paint(g, (at): Rgb => mixRgb(SNOW, LINE, Math.abs(at.x) < 0.005 ? 0.5 : 0.5 * smooth(0.2, 0.8, Math.sin(at.z * 42 + Math.abs(at.x) * 30))));
}

/** Larger than life, like everything that has to be seen from a fast car. */
const SCALE = 2.7;
/** Metres over the road, and those by which it is ahead of the car. */
const HIGH = 2.5;
const AHEAD = { least: 18, most: 31 } as const;
/** Metres over the road at which a feather floats, and seconds until it has come down there. */
const FLOAT = 1;
const FALLS = 0.9;
const MOST_FEATHERS = 16;
/** Metres between two sparks of the light that falls from its wings, and how many there are. */
const DUST = 3;
const MOST_DUST = 14;
/** Seconds it can be seen once it leaves. */
const LEAVES = 3.6;

/** The bird in front of the car and the feathers behind it. The rules are in src/racing/pheasant.ts. */
export class Pheasant {
  readonly group = new Group();
  private readonly bird = new Group();
  private readonly wings: readonly Mesh[];
  private readonly feathers: InstancedMesh;
  private readonly motes: InstancedLayer;
  private readonly material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: DoubleSide, emissive: '#c4d4ea', emissiveIntensity: 0.12 });
  private flight: Flight | null = null;
  /** Clock of each feather since it was lost, -1 before. */
  private readonly age = new Float32Array(MOST_FEATHERS);
  private state: 'hidden' | 'flies' | 'leaves' = 'hidden';
  private s = 0;
  private speed = 0;
  private clock = 0;
  private since = 0;
  private roll = 0;
  private readonly away = new Vector3();
  private readonly at = { x: 0, y: 0, z: 0 };
  private readonly next = { x: 0, y: 0, z: 0 };
  private readonly matrix = new Matrix4();
  private readonly turn = new Quaternion();
  private readonly euler = new Euler();
  private readonly spot = new Vector3();
  private readonly size = new Vector3();

  constructor(private readonly path: RoadPath, private readonly heaps: Heaps, stage: SnowStage) {
    this.material.userData.snowless = true;
    // Its white shines a little by itself, its black does not.
    this.material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor.rgb;');
    };
    this.material.customProgramCacheKey = () => 'pheasant';
    const wing = wingShape();
    this.wings = [1, -1].map((side) => {
      const mesh = new Mesh(wing, this.material);
      mesh.scale.x = side;
      return mesh;
    });
    const body = new Mesh(bodyShape(), this.material);
    this.bird.add(body, ...this.wings);
    for (const mesh of [body, ...this.wings]) mesh.castShadow = true;
    this.bird.scale.setScalar(SCALE);
    this.bird.rotation.order = 'YXZ';
    this.feathers = new InstancedMesh(featherShape(), this.material, MOST_FEATHERS);
    this.feathers.frustumCulled = false;
    this.feathers.castShadow = true;
    this.motes = moteLayer('feather-motes', stage.uniforms, MOST_FEATHERS + MOST_DUST);
    this.group.add(this.bird, this.feathers, this.motes.mesh);
    this.start(null);
  }

  /** `bright`: more than 1 when it is dark all round. */
  start(flight: Flight | null, bright = 1): void {
    this.flight = flight;
    this.state = 'hidden';
    this.age.fill(-1);
    this.bird.visible = this.feathers.visible = false;
    this.feathers.count = 0;
    this.material.emissiveIntensity = 0.12 * bright;
    this.motes.commit(0);
  }

  /** Out of the snow, in front of the car. */
  rise(player: { s: number; speed: number }): void {
    const { flight, path, at } = this;
    if (!flight) return;
    this.state = 'flies';
    this.s = Math.max(flight.from, player.s + 8);
    this.speed = 5;
    this.clock = this.since = this.roll = 0;
    path.toWorld(this.s, flight.at(this.s), at);
    this.bird.visible = true;
    this.heaps.scatter(this.s, flight.at(this.s), 0, 0);
  }

  catch(s: number, d: number, velocity: { x: number; z: number }): void {
    this.path.toWorld(s, d, this.at);
    this.heaps.sparkle(this.at, velocity.x, velocity.z, 7);
  }

  update(dt: number, player: { s: number; speed: number }): void {
    const { flight } = this;
    if (!flight || this.state === 'hidden' && !this.feathers.visible) return;
    this.clock += dt;
    if (this.state !== 'hidden') this.fly(dt, flight, player);
    this.float(dt, flight, player.s);
  }

  private fly(dt: number, flight: Flight, player: { s: number; speed: number }): void {
    const { path, bird, at, next, away } = this;
    this.since += dt;
    if (this.state === 'flies') {
      // As fast as the car, always the same second or so ahead of it.
      const want = player.s + Math.min(AHEAD.most, Math.max(AHEAD.least, player.speed * 1.12));
      const to = Math.max(0, player.speed + (want - this.s) * 1.5);
      this.speed += (to - this.speed) * (1 - Math.exp(-dt / 0.22));
      this.s = Math.max(this.s, this.s + this.speed * dt);
      const up = smooth(0, 0.8, this.since);
      const sits = smooth(6, 2, this.speed) * up;
      path.toWorld(this.s, flight.at(this.s), at);
      path.toWorld(this.s + 3, flight.at(this.s + 3), next);
      const heading = Math.atan2(at.x - next.x, at.z - next.z);
      const high = up * (HIGH + 0.18 * Math.sin(this.clock * 2.3)) * (1 - sits) + 0.3 * sits;
      const before = bird.rotation.y;
      let yaw = heading - before;
      yaw -= Math.round(yaw / (2 * Math.PI)) * 2 * Math.PI;
      bird.position.set(at.x, at.y + high, at.z);
      this.roll += (Math.max(-0.6, Math.min(0.6, this.since < 0.1 ? 0 : (yaw / Math.max(dt, 1e-3)) * 0.8)) - this.roll) * (1 - Math.exp(-dt / 0.18));
      bird.rotation.set(Math.atan2(next.y - at.y, 3) + 0.5 * (1 - up), heading, this.roll);
      if (this.s > flight.to) {
        this.state = 'leaves';
        this.since = 0;
        const v = Math.max(16, this.speed);
        const h = path.lookup(path.heading, this.s);
        // On towards the clouds, to the left and up.
        away.set(-Math.sin(h) * v - Math.cos(h) * 7, 5.5, -Math.cos(h) * v + Math.sin(h) * 7);
      }
      this.beat(sits);
      return;
    }
    if (this.since > LEAVES) {
      this.state = 'hidden';
      bird.visible = false;
      return;
    }
    bird.position.addScaledVector(away, dt);
    bird.rotation.set(0.3, Math.atan2(-away.x, -away.z), 0.25);
    this.beat(0);
  }

  /** A few quick beats, then it glides on stiff wings. */
  private beat(sits: number): void {
    const hurry = this.state === 'leaves' || this.since < 1.3;
    const glide = hurry ? 0 : smooth(0.62, 0.7, (this.clock * 0.62) % 1) * smooth(1, 0.94, (this.clock * 0.62) % 1);
    const swing = 0.12 + (1 - glide) * 0.85 * Math.sin(this.clock * (hurry ? 44 : 34));
    this.wings.forEach((wing, i) => {
      const side = i ? -1 : 1;
      wing.rotation.z = side * (swing * (1 - sits) - 0.5 * sits);
      wing.rotation.y = -side * 1.15 * sits;
      wing.scale.x = side * (1 - 0.35 * sits);
    });
  }

  private float(dt: number, flight: Flight, s: number): void {
    const { path, feathers, motes, matrix, turn, euler, spot, size, age, at } = this;
    let n = 0;
    flight.feathers.forEach((f, i) => {
      if (i >= MOST_FEATHERS) return;
      if (age[i] < 0) {
        if (this.state === 'hidden' || this.s < f.s) return;
        age[i] = 0;
      }
      age[i] += dt;
      if (f.caught >= 0 || f.s < s - 25) return;
      path.toWorld(f.s, f.d, at);
      const down = Math.min(1, age[i] / FALLS);
      const sway = (1 - down) * Math.sin(age[i] * 9 + i);
      const h = path.lookup(path.heading, f.s);
      spot.set(at.x + Math.cos(h) * sway * 0.5, at.y + HIGH + (FLOAT - HIGH) * down * (2 - down) + 0.08 * Math.sin(this.clock * 2.6 + i), at.z - Math.sin(h) * sway * 0.5);
      // Upright enough to show its flat side to those who come.
      turn.setFromEuler(euler.set(0.95 + 0.25 * Math.sin(this.clock * 1.9 + i * 2), h + 0.5 * Math.sin(this.clock * 1.4 + i), 0.5 * sway + 0.3 * Math.sin(this.clock * 1.1 + i), 'YXZ'));
      feathers.setMatrixAt(n, matrix.compose(spot, turn, size.setScalar(1.6)));
      motes.data.set([spot.x, spot.y, spot.z, 0.95, 1, 0.75 * Math.min(1, age[i] * 3), i * 1.7, 0], n * motes.stride);
      n++;
    });
    feathers.count = n;
    feathers.visible = n > 0 || this.state === 'flies';
    if (n) feathers.instanceMatrix.needsUpdate = true;
    // The way it has flown, in sparks that sink down behind it.
    let m = n;
    for (let station = Math.floor((this.s - 2) / DUST) * DUST; this.state === 'flies' && station > Math.max(flight.from, s + 5) && m < n + MOST_DUST; station -= DUST) {
      const back = this.s - station;
      path.toWorld(station, flight.at(station) + 0.35 * Math.sin(station * 2.1), at);
      motes.data.set([at.x, at.y + HIGH - 0.2 - 1.5 * smooth(0, 16, back), at.z, 0.2, 1, smooth(0, 3, back) * smooth(DUST * MOST_DUST, 12, back), station * 1.3, 0], m++ * motes.stride);
    }
    motes.commit(m);
  }

  showAll(at: Vector3): void {
    this.bird.position.copy(at);
    this.bird.visible = this.feathers.visible = true;
    this.feathers.setMatrixAt(0, this.matrix.makeTranslation(at.x, at.y, at.z));
    this.feathers.instanceMatrix.needsUpdate = true;
    this.feathers.count = 1;
    this.motes.data.set([at.x, at.y, at.z, 0.1, 0, 1, 0, 0], 0);
    this.motes.commit(1);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.bird.traverse((o) => (o as Mesh).geometry?.dispose());
    this.feathers.geometry.dispose();
    this.feathers.dispose();
    this.material.dispose();
    this.motes.dispose();
  }
}
