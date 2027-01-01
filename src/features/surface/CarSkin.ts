import { Vector3, Vector4 } from 'three';
import { smoothstep } from '../../camera/springs';
import type { VehicleTelemetry } from '../../core/types';
import type { CarSurface } from '../../vehicle/materials/surface';
import type { VehicleModel } from '../../vehicle/VehicleModel';
import type { Roadsides } from './Roadsides';

/** Metres from the camera over which the surroundings fade out of the lacquer. */
const NEAR = [45, 75];
/** Metres after which a car wears two thirds of the dust its road has to give. */
const DUST_WAY = 2200;
/** The fine pattern on walls and road is gone at this speed, m/s. */
const BLUR = [14, 42];

const back = new Vector3();
const face = new Vector4();
const hue = new Vector4();

export interface Air {
  /** 0..1 rain that falls here. */
  rain: number;
  canopy: number;
}

/** What one car picks up on its way: only for the eye, no rule looks at it. */
export class CarSkin {
  private readonly surface: CarSurface | null;
  private run = 0;
  private dust = 0;
  private wet = 0;
  private heat = 0;
  private fresh = true;

  constructor(private readonly model: VehicleModel, private readonly roadsides: Roadsides) {
    this.surface = model.surface;
    this.reset();
  }

  /** Washed, dry and cold, on the grid. */
  reset(): void {
    this.run = this.dust = this.wet = this.heat = 0;
    this.fresh = true;
  }

  /** Every frame; `dt` is 0 while paused. */
  update(dt: number, t: VehicleTelemetry, air: Air, distance: number): void {
    const u = this.surface;
    if (!u) return;
    const { roadsides } = this;
    const { path } = roadsides;
    const { speed } = t;

    // Energy goes into the discs with the square of the speed, and the wind carries it away.
    this.heat += dt * ((t.brake > 0.05 ? t.brake : 0) * (speed / 48) ** 2 * 1.5 - this.heat * (0.22 + speed * 0.006));
    this.heat = Math.min(1, Math.max(0, this.heat));
    this.model.glowDiscs(smoothstep(0.24, 0.95, this.heat));

    u.near.value = 1 - smoothstep(NEAR[0], NEAR[1], distance);
    if (u.near.value <= 0) return;
    const { dims } = t.spec;
    const heading = path.lookup(path.heading, t.s);
    back.set(0, 0, 1).applyQuaternion(t.quaternion);
    const sin = back.x * Math.cos(heading) - back.z * Math.sin(heading);
    const cos = back.x * Math.sin(heading) + back.z * Math.cos(heading);
    const length = Math.hypot(sin, cos) || 1;
    u.at.value.set(t.d, cos / length, sin / length, t.s);

    // Where one kind of barrier ends and the next begins, the picture of it changes within a few metres.
    const ease = this.fresh ? 1 : 1 - Math.exp(-dt * (2 + speed * 0.3));
    for (const side of [0, 1] as const) {
      roadsides.at(t.s, side, face, hue);
      u.sides.value[side].lerp(face, ease);
      u.hues.value[side].lerp(hue, ease);
    }
    const [r, g, b] = roadsides.road;
    const dark = 1 - 0.45 * t.wetness;
    u.road.value.set(r * dark, g * dark, b * dark, path.lookup(t.d < 0 ? path.halfLeft : path.halfRight, t.s));
    u.over.value.set(air.canopy, 1 - 0.85 * smoothstep(BLUR[0], BLUR[1], speed), dims.width / 2, dims.length / 2);
    u.axles.value.set(-dims.wheelbase / 2, dims.wheelbase / 2);

    // Wet from above and from the wheels; it dries in the wind.
    const rain = Math.min(1, air.rain * (1 - 0.5 * air.canopy) + 0.35 * t.wetness * smoothstep(8, 30, speed) * (air.rain > 0 ? 1 : 0.4));
    const soaking = this.fresh ? 1 : 1 - Math.exp(-dt * (rain > this.wet ? 0.8 : 0.1 + speed * 0.006));
    this.wet += (rain - this.wet) * soaking;
    this.run += dt * Math.min(2.6, 0.12 + speed * 0.05);
    u.rain.value.set(this.wet, this.run, smoothstep(6, 26, speed));

    const loose = t.surface === 'asphalt' ? 1 : 7;
    const most = roadsides.dust.amount * (1 - 0.65 * this.wet);
    const way = (speed * dt * loose) / DUST_WAY;
    this.dust += (most - this.dust) * (1 - Math.exp(-way * (this.dust > most ? 6 : 1)));
    const [dr, dg, db] = roadsides.dust.colour;
    const mud = 1 - 0.4 * this.wet;
    u.dust.value.set(dr * mud, dg * mud, db * mud, this.dust);
    this.fresh = false;
  }
}
