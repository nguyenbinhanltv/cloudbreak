import { ConeGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry, Vector3, type BufferGeometry, type Object3D } from 'three';
import type { VehicleTelemetry } from '../../core/types';
import type { HatId } from '../../racing/hats';
import { HAT_FLIES, type SnowHunt, type SnowmanPlace } from '../../racing/SnowHunt';
import type { RoadPath } from '../../world/RoadPath';
import type { Heaps } from './Heaps';
import { HAT_SHAPES } from './hats';
import { join, linear, lump, mixRgb, paint, snowMaterial, WHITE } from './shapes';

/** Middle of the head above the road, and the rim of the hat above that. */
const NECK = 1.68;
const RIM = 0.2;
/** Metres from which it turns its head after the car. */
const LOOKS = 90;
/** Seconds that the head rolls about. */
const ROLLS = 5;

const SHADE = [0.5, 0.58, 0.72] as const;
const ball = (seed: number, r: number, y: number): BufferGeometry =>
  paint(lump(3, seed, 0.12).scale(r, r * 0.94, r).translate(0, y, 0), (at) => mixRgb(SHADE, WHITE, Math.min(1, Math.max(0, (at.y - y) / r + 1.05))));

function trunk(): BufferGeometry {
  const [coal, twig, wool] = [linear('#17181b'), linear('#4a3524'), linear('#1f6d5c')];
  const parts = [ball(3, 0.62, 0.5), ball(8, 0.46, 1.18)];
  for (const [y, z] of [[1.36, 0.41], [1.2, 0.46], [1.03, 0.45]]) parts.push(paint(new SphereGeometry(0.04, 7, 5).translate(0, y, z), coal));
  for (const side of [-1, 1]) {
    const limb = (length: number, thick: number, turn: number, x: number, y: number): BufferGeometry =>
      paint(new CylinderGeometry(thick * 0.6, thick, length, 5).translate(0, length / 2, 0).rotateZ(-side * turn).translate(side * x, y, 0), twig);
    parts.push(limb(0.72, 0.028, 0.95, 0.38, 1.24), limb(0.22, 0.016, 0.35, 0.82, 1.54), limb(0.2, 0.016, 1.5, 0.78, 1.51));
  }
  // The scarf, with one end down the chest.
  parts.push(paint(new TorusGeometry(0.28, 0.075, 7, 20).rotateX(Math.PI / 2).scale(1, 1.1, 1).translate(0, 1.47, 0), wool));
  parts.push(paint(new CylinderGeometry(0.07, 0.08, 0.42, 6).scale(1, 1, 0.45).rotateX(-0.12).translate(0.17, 1.24, 0.41), wool));
  return join(parts);
}

/** Around its middle, so that it can roll. */
function head(): BufferGeometry {
  const [coal, carrot] = [linear('#17181b'), linear('#f07a1c')];
  const on = (g: BufferGeometry, up: number, side: number, out = 0.3): BufferGeometry => g.rotateX(-up).rotateY(side).translate(out * Math.cos(up) * Math.sin(side), out * Math.sin(up), out * Math.cos(up) * Math.cos(side));
  return join([
    ball(5, 0.32, 0),
    ...[-0.36, 0.36].map((side) => paint(on(new SphereGeometry(0.043, 8, 6), 0.28, side), coal)),
    ...[-0.5, -0.26, 0, 0.26, 0.5].map((side) => paint(on(new SphereGeometry(0.022, 6, 4), -0.33 + 0.5 * side * side, side), coal)),
    paint(new ConeGeometry(0.05, 0.36, 8).rotateX(Math.PI / 2).translate(0, 0.01, 0.46), carrot),
  ]);
}

/** One of him stands beside the lane in every run. Whoever knocks him over drives on with his hat on the roof. */
export class Snowman {
  readonly root = new Group();
  private readonly head: Mesh;
  private readonly trunk: Mesh;
  private readonly hat: Mesh;
  private readonly shapes: Partial<Record<HatId, BufferGeometry>> = {};
  private place: SnowmanPlace | null = null;
  /** Seconds since he was hit, negative while he stands. */
  private age = -1;
  private facing = 0;
  private look = 0;
  private readonly from = new Vector3();
  private readonly to = new Vector3();
  private readonly v = new Vector3();
  private ground = 0;
  private readonly below = new Vector3();
  /** The car's roof: an empty object that leans with the body. */
  private roof: Object3D | null = null;
  /** The hat on the roof: how it leans, and how fast that changes. */
  private readonly lean = { x: 0, z: 0, vx: 0, vz: 0, drop: 0 };

  constructor(private readonly path: RoadPath, private readonly heaps: Heaps) {
    const snow = snowMaterial();
    this.trunk = new Mesh(trunk(), snow);
    this.head = new Mesh(head(), snow);
    this.hat = new Mesh(undefined, new MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }));
    for (const mesh of [this.trunk, this.head, this.hat]) mesh.castShadow = mesh.receiveShadow = true;
    this.root.add(this.trunk, this.head, this.hat);
    this.root.visible = false;
  }

  start(hunt: SnowHunt | null, roof: Object3D | null): void {
    const place = (this.place = hunt?.man ?? null);
    this.roof = roof;
    this.age = -1;
    this.root.visible = place !== null;
    this.root.add(this.hat);
    if (!place) return;
    this.dress(hunt!.hat);
    const { path, from } = this;
    path.toWorld(place.s, place.d, from);
    this.ground = from.y;
    // Turned to whoever comes up the road, a little towards the middle of it.
    this.facing = path.lookup(path.heading, place.s) + Math.sign(place.d) * -0.35;
    this.trunk.visible = true;
    this.trunk.position.copy(from);
    this.trunk.rotation.set(0, this.facing, 0);
    this.trunk.scale.setScalar(1);
    this.look = 0;
    this.pose();
  }

  private dress(hat: HatId): void {
    this.hat.geometry = this.shapes[hat] ??= HAT_SHAPES[hat]();
  }

  /** On its neck, the hat on it. */
  private pose(): void {
    const { head: h, hat, from, facing, look } = this;
    h.position.set(from.x, from.y + NECK, from.z);
    h.rotation.set(0, facing + look, 0.05);
    h.scale.setScalar(1);
    h.visible = true;
    hat.position.set(from.x, from.y + NECK + RIM, from.z);
    hat.rotation.set(-0.08, facing + look, -0.12);
    hat.scale.setScalar(1);
    hat.visible = true;
  }

  burst(player: VehicleTelemetry): void {
    const { path, place, v } = this;
    if (!place || this.age >= 0) return;
    this.age = 0;
    this.trunk.visible = false;
    const { velocity } = player;
    const heading = path.lookup(path.heading, place.s);
    for (const lift of [0.2, 0.9]) this.heaps.scatter(place.s, place.d, velocity.x, velocity.z, lift);
    // The head hops along beside the car, faster than it at first.
    const aside = Math.sign(place.d) * -1;
    v.set(velocity.x * 1.12 + aside * 1.5 * Math.cos(heading), 6.2, velocity.z * 1.12 - aside * 1.5 * Math.sin(heading));
    this.from.copy(this.hat.position);
  }

  /** The rules say when: the hat is on the car. */
  wear(): void {
    if (!this.roof) return;
    this.roof.add(this.hat);
    this.hat.position.set(0, 0, 0);
    this.hat.rotation.set(0, 0, 0);
    Object.assign(this.lean, { x: 0.3, z: -0.25, vx: 0, vz: 3, drop: 1 });
  }

  update(dt: number, player: VehicleTelemetry): void {
    const { place, hat, roof, from, to } = this;
    if (!place) return;
    if (this.age < 0) {
      this.root.visible = Math.abs(place.s - player.s) < 260;
      if (!this.root.visible) return;
      const { x, z } = player.position;
      const near = Math.hypot(x - from.x, z - from.z);
      const want = near < LOOKS ? Math.atan2(x - from.x, z - from.z) - this.facing : 0;
      const turn = Math.max(-1.9, Math.min(1.9, Math.atan2(Math.sin(want), Math.cos(want))));
      this.look += (turn - this.look) * (1 - Math.exp(-5 * dt));
      this.pose();
      return;
    }
    this.age += dt;
    this.roll(dt);
    if (hat.parent === this.root) {
      // On its way to a roof that drives on: a bow, and three turns.
      const u = Math.min(1, this.age / HAT_FLIES);
      if (roof) roof.getWorldPosition(to);
      else to.copy(player.position);
      hat.position.lerpVectors(from, to, u * u * (3 - 2 * u) * 0.35 + u * 0.65);
      hat.position.y = from.y + (to.y - from.y) * u + 2.1 * 4 * u * (1 - u);
      hat.rotation.set(Math.sin(u * Math.PI) * 0.7, this.facing + u * Math.PI * 6, Math.sin(u * Math.PI) * 0.5);
      return;
    }
    this.sway(dt, player);
  }

  /** It sits loosely: leans against every change of speed and direction, and trembles in the wind. */
  private sway(dt: number, { longAccel, latAccel, speed }: VehicleTelemetry): void {
    const { lean, hat } = this;
    const step = Math.min(dt, 1 / 30);
    lean.vx += ((-0.1 - 0.012 * longAccel - lean.x) * 130 - lean.vx * 9) * step;
    lean.vz += ((-0.014 * latAccel - lean.z) * 130 - lean.vz * 9) * step;
    lean.x += lean.vx * step;
    lean.z += lean.vz * step;
    lean.drop *= Math.exp(-14 * step);
    const wind = Math.min(1, speed / 50) * 0.012;
    hat.rotation.set(lean.x + wind * Math.sin(this.age * 47), Math.PI + 0.3, lean.z + wind * Math.sin(this.age * 39 + 1));
    hat.scale.set(1 + 0.18 * lean.drop, 1 - 0.35 * lean.drop, 1 + 0.18 * lean.drop);
  }

  private roll(dt: number): void {
    const { head: h, v, age } = this;
    if (!h.visible) return;
    v.y -= 11 * dt;
    h.position.addScaledVector(v, dt);
    // The road goes up and down on the way.
    const under = this.path.nearest(h.position.x, h.position.z, 40, this.ground);
    if (under) {
      this.path.toWorld(under.s, under.d, this.below);
      this.ground = this.below.y;
    }
    const floor = this.ground + 0.3;
    if (h.position.y < floor) {
      h.position.y = floor;
      v.y = Math.abs(v.y) > 1.2 ? Math.abs(v.y) * 0.52 : 0;
      v.x *= 0.86;
      v.z *= 0.86;
    }
    const speed = Math.hypot(v.x, v.z);
    h.rotation.x += speed * dt * 1.6;
    h.rotation.y += dt * 2.2;
    h.scale.setScalar(Math.min(1, Math.max(0, ROLLS - age) * 2));
    h.visible = age < ROLLS;
  }

  /** Every part once in front of the camera, so that no shader is made during the run. */
  showAll(at: Vector3): void {
    if (!this.place) return;
    this.root.visible = true;
    this.trunk.position.copy(at);
    this.head.position.copy(at);
    this.hat.position.copy(at);
  }

  dispose(): void {
    this.hat.removeFromParent();
    for (const shape of Object.values(this.shapes)) shape.dispose();
    this.trunk.geometry.dispose();
    this.head.geometry.dispose();
    (this.trunk.material as MeshStandardMaterial).dispose();
    (this.hat.material as MeshStandardMaterial).dispose();
  }
}
