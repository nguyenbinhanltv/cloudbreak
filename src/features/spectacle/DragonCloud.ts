import { Vector3 } from 'three';
import type { VehicleId, VehicleTelemetry } from '../../core/types';
import type { EffectsFrame } from '../../effects/EffectsSystem';
import { approach, smoothstep } from '../../effects/fx-common';
import { ANCHORS, TrailHistory } from '../../effects/fx-trails';
import type { Dragon } from '../../effects/snow/Dragon';
import { SCALES } from '../../racing/dragon';
import type { RaceManager } from '../../racing/RaceManager';
import type { Place, SessionFeature } from '../SessionFeatures';

const right = new Vector3();
const up = new Vector3();
const back = new Vector3();
/** Metres of road in which the strands wind round each other once. */
const TURN = 8.5;
/** With so many scales two golden strands join in. */
const GOLD = 4;

/** How fast the young dragon flies round the car, metres a second, and how near the camera may come before it gets out of its way. */
const FLIES = 4.2;
const CLOSE = 3.6;

/**
 * The cloud of the dragon: strands of shining mist that flow along the flanks of the player's car and wind about each other
 * behind it. Every scale of ice makes them longer and brighter; with all of them a young dragon flies round the car.
 */
export class DragonCloud implements SessionFeature {
  private readonly history = new TrailHistory();
  private readonly tips = Array.from({ length: ANCHORS }, () => new Vector3());
  private race: RaceManager | null = null;
  private strength = 0;
  private way = 0;
  /** Asked for with the last scale but one, so that it is there when the last one comes. */
  private young: Dragon | null = null;
  private asked = false;
  private gone = false;
  private clock = 0;

  constructor(private readonly place: Place) {}

  start(race: RaceManager): void {
    this.race = race;
    this.history.clear();
    this.strength = 0;
    this.young?.hide();
    if (this.asked || (race.config.wake ?? 0) < SCALES - 1) return;
    this.asked = true;
    void this.place.youngDragon().then((dragon) => {
      if (!dragon) return;
      if (this.gone) return dragon.dispose();
      this.young = dragon;
      dragon.light(0.6, 3.5);
      this.place.scene.add(dragon.group);
    });
  }

  onEvent(name: string, payload: unknown): void {
    if (name === 'respawn' && (payload as { vehicle: VehicleId }).vehicle === this.race?.player.id) this.history.clear();
  }

  light(dt: number, { player: car }: EffectsFrame): void {
    const scales = Math.min(SCALES, this.race?.config.wake ?? 0);
    if (!scales) return;
    const { uniforms: u, trails } = this.place.effects.shared;
    const { dims } = car.spec;
    const wanted = smoothstep(12, 30, car.speed) * (car.boostLevel ? 1.5 : 1);
    this.strength += (wanted - this.strength) * approach(3, dt);
    this.way += car.speed * dt;
    right.set(1, 0, 0).applyQuaternion(car.quaternion);
    up.set(0, 1, 0).applyQuaternion(car.quaternion);
    back.set(0, 0, 1).applyQuaternion(car.quaternion);
    this.fly(dt, car, scales);
    // From the front wheels on, so that one sees them from behind the car.
    const rear = (dims.setback ?? 0) - dims.length * 0.24;
    for (let a = 0; a < ANCHORS; a++) {
      const side = a % 2 ? 1 : -1;
      // The golden ones wind the other way round, closer in.
      const turn = (this.way / TURN) * Math.PI * 2 * (a < 2 ? 1 : -1) + (side > 0 ? 0 : Math.PI * 0.7);
      const reach = a < 2 ? 0.3 : 0.16;
      this.tips[a].copy(car.position).addScaledVector(right, side * (dims.width / 2 + 0.12) + reach * Math.cos(turn)).addScaledVector(up, 0.62 + reach * 1.15 * Math.sin(turn)).addScaledVector(back, rear);
    }
    this.history.record(this.tips);
    const s = this.strength;
    if (s < 0.02) return;
    const share = scales / SCALES;
    const k = (s * (0.5 + 0.8 * share)) / u.uGlow.value;
    const length = (2.6 + 6 * share) * Math.min(1.15, 0.5 + 0.5 * s);
    for (let a = 0; a < 2; a++) trails.add(this.history, a, length, 0.07 + 0.06 * share, 0.12 * k, 0.6 * k, 1.15 * k, 2.2);
    if (scales >= GOLD) for (let a = 2; a < ANCHORS; a++) trails.add(this.history, a, length * 0.8, 0.03, 1.5 * k, 0.85 * k, 0.24 * k, 0.9);
  }

  /** Round and round: high before the windscreen, where one sees it over the roof, low behind the boot. */
  private fly(dt: number, car: VehicleTelemetry, scales: number): void {
    const { young, place } = this;
    if (!young) return;
    young.group.visible = scales === SCALES && place.camera.position.distanceTo(car.position) > CLOSE;
    if (!young.group.visible) return;
    this.clock += dt;
    const { dims } = car.spec;
    const wide = dims.width / 2 + 0.62;
    const long = dims.length / 2 + 0.3;
    const round = (wide + long) / 2;
    const middle = dims.setback ?? 0;
    young.follow((behind, at) => {
      const turn = (this.clock * FLIES - behind) / round;
      const before = Math.cos(turn);
      const bob = 0.1 * Math.sin(turn * 5 + this.clock * 1.7);
      at.x = car.position.x; at.y = car.position.y; at.z = car.position.z;
      const [r, u, b] = [wide * Math.sin(turn), dims.height * 0.78 + 0.5 * before + bob, middle - long * before];
      at.x += right.x * r + up.x * u + back.x * b;
      at.y += right.y * r + up.y * u + back.y * b;
      at.z += right.z * r + up.z * u + back.z * b;
    }, null);
  }

  update(): void {
    // All of it happens in light().
  }

  dispose(): void {
    this.gone = true;
    this.young?.dispose();
    this.race = null;
  }
}
