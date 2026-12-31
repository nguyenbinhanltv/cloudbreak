import { Quaternion } from 'three';
import type { BoostLevel, SurfaceKind, VehicleTelemetry } from '../../core/types';

/** What has to be exact at any distance from the origin: position, station, how far each wheel has turned. */
export const FLOATS = 8;
/** Everything else, each as a whole number of steps of its own size. */
const STEPS: readonly number[] = [
  // Attitude, velocity in the world, place across the road.
  ...Array<number>(4).fill(1 / 32767), 0.01, 0.01, 0.01, 0.001,
  // Speed, forwards, to the side, slip angle, yaw rate, front wheels.
  0.01, 0.01, 0.01, 1e-4, 1e-3, 1e-4,
  // Pull ahead and to the side, pedals, revs, energy.
  0.005, 0.005, 1e-4, 1e-4, 1e-4, 0.01,
  // Lean of the body, wing, contact with a barrier and where, water, time in the air, metres slid.
  1e-4, 1e-4, 1e-4, 1e-4, 1e-4, 1e-3, 1e-3, 1e-4, 1e-3, 0.1,
  // Each wheel: place from the middle of the car, spring, slip.
  ...Array.from({ length: 4 }, () => [1e-3, 1e-3, 1e-3, 1e-4, 1e-4]).flat(),
];
/** One more for the things that are either so or not. */
export const SHORTS = STEPS.length + 1;

const SLIP = 11;
const WHEELS = 30;
const SURFACES: readonly SurfaceKind[] = ['asphalt', 'shoulder', 'ramp', 'air'];
const GROUNDED = 1 << 6, DRIFTING = 1 << 7, CONTACT = 1 << 10, CUT = 1 << 14;

const a = new Float64Array(FLOATS + STEPS.length);
const b = new Float64Array(FLOATS + STEPS.length);
const from = new Quaternion();
const to = new Quaternion();

const clampShort = (v: number): number => (v > 32767 ? 32767 : v < -32768 ? -32768 : Math.round(v));

/** Writes one car as it is now. `cut`: it was put somewhere else since the last time, so nothing leads from there to here. */
export function pack(t: VehicleTelemetry, cut: boolean, floats: Float32Array, shorts: Int16Array, slot: number): void {
  const { position: p, quaternion: q, velocity: v, wheels } = t;
  const f = slot * FLOATS;
  floats[f] = p.x;
  floats[f + 1] = p.y;
  floats[f + 2] = p.z;
  floats[f + 3] = t.s;
  let i = FLOATS;
  a[i++] = q.x; a[i++] = q.y; a[i++] = q.z; a[i++] = q.w;
  a[i++] = v.x; a[i++] = v.y; a[i++] = v.z; a[i++] = t.d;
  a[i++] = t.speed; a[i++] = t.forwardSpeed; a[i++] = t.lateralSpeed; a[i++] = t.slipAngle; a[i++] = t.yawRate; a[i++] = t.steerAngle;
  a[i++] = t.longAccel; a[i++] = t.latAccel; a[i++] = t.throttle; a[i++] = t.brake; a[i++] = t.rpm; a[i++] = t.energy;
  a[i++] = t.bodyRoll; a[i++] = t.bodyPitch; a[i++] = t.bodyHeave; a[i++] = t.aero; a[i++] = t.scraping;
  a[i++] = t.rubAhead; a[i++] = t.rubRight; a[i++] = t.wetness; a[i++] = t.airTime; a[i++] = t.driftDistance;
  let flags = (t.gear + 1) | (t.boostLevel << 4) | (SURFACES.indexOf(t.surface) << 8);
  if (t.grounded) flags |= GROUNDED;
  if (t.drifting) flags |= DRIFTING;
  if (cut) flags |= CUT;
  for (let w = 0; w < 4; w++) {
    const wheel = wheels[w];
    floats[f + 4 + w] = wheel.spin;
    a[i++] = wheel.position.x - p.x; a[i++] = wheel.position.y - p.y; a[i++] = wheel.position.z - p.z;
    a[i++] = wheel.suspension; a[i++] = wheel.slip;
    if (wheel.contact) flags |= CONTACT << w;
  }
  const o = slot * SHORTS;
  for (let k = 0; k < STEPS.length; k++) shorts[o + k] = clampShort(a[FLOATS + k] / STEPS[k]);
  shorts[o + STEPS.length] = flags;
}

function read(out: Float64Array, floats: Float32Array, shorts: Int16Array, slot: number): number {
  const f = slot * FLOATS;
  const o = slot * SHORTS;
  for (let k = 0; k < FLOATS; k++) out[k] = floats[f + k];
  for (let k = 0; k < STEPS.length; k++) out[FLOATS + k] = shorts[o + k] * STEPS[k];
  return shorts[o + STEPS.length];
}

type Writable<T> = { -readonly [K in keyof T]: T[K] };

/**
 * Writes the car between two slots into `out`: `u` is 0 at the first and 1 at the second, `apart` the seconds from one to the
 * other. Its way is bent by the two velocities, so that thirty places a second are enough for a smooth one.
 */
export function unpack(floats: Float32Array, shorts: Int16Array, first: number, second: number, u: number, apart: number, out: VehicleTelemetry): void {
  let flags = read(a, floats, shorts, first);
  const next = read(b, floats, shorts, second);
  if (next & CUT) {
    // Put back on the road: it is either still there or already here.
    if (u >= 0.5) {
      a.set(b);
      flags = next;
    }
    u = 0;
  }
  const t = out as Writable<VehicleTelemetry>;
  const q = FLOATS;
  const uu = u * u;
  const uuu = uu * u;
  const h0 = 2 * uuu - 3 * uu + 1, h1 = (uuu - 2 * uu + u) * apart, h2 = 3 * uu - 2 * uuu, h3 = (uuu - uu) * apart;
  const x = h0 * a[0] + h1 * a[q + 4] + h2 * b[0] + h3 * b[q + 4];
  const y = h0 * a[1] + h1 * a[q + 5] + h2 * b[1] + h3 * b[q + 5];
  const z = h0 * a[2] + h1 * a[q + 6] + h2 * b[2] + h3 * b[q + 6];
  t.position.set(x, y, z);
  from.set(a[q], a[q + 1], a[q + 2], a[q + 3]);
  to.set(b[q], b[q + 1], b[q + 2], b[q + 3]);
  t.quaternion.slerpQuaternions(from, to, u).normalize();
  // A car that slides backwards jumps from one half turn to the other.
  if (Math.abs(b[q + SLIP] - a[q + SLIP]) > Math.PI) b[q + SLIP] = a[q + SLIP];
  for (let k = 3; k < a.length; k++) a[k] += (b[k] - a[k]) * u;

  let i = q + 4;
  t.velocity.set(a[i++], a[i++], a[i++]);
  t.s = a[3];
  t.d = a[i++];
  t.speed = a[i++]; t.forwardSpeed = a[i++]; t.lateralSpeed = a[i++]; t.slipAngle = a[i++]; t.yawRate = a[i++]; t.steerAngle = a[i++];
  t.longAccel = a[i++]; t.latAccel = a[i++]; t.throttle = a[i++]; t.brake = a[i++]; t.rpm = a[i++]; t.energy = a[i++];
  t.bodyRoll = a[i++]; t.bodyPitch = a[i++]; t.bodyHeave = a[i++]; t.aero = a[i++]; t.scraping = a[i++];
  t.rubAhead = a[i++]; t.rubRight = a[i++]; t.wetness = a[i++]; t.airTime = a[i++]; t.driftDistance = a[i++];
  t.gear = (flags & 15) - 1;
  t.boostLevel = ((flags >> 4) & 3) as BoostLevel;
  t.grounded = (flags & GROUNDED) !== 0;
  t.drifting = (flags & DRIFTING) !== 0;
  t.surface = SURFACES[(flags >> 8) & 3];
  for (let w = 0; w < 4; w++) {
    const wheel = t.wheels[w];
    const o = q + WHEELS + w * 5;
    wheel.position.set(x + a[o], y + a[o + 1], z + a[o + 2]);
    wheel.suspension = a[o + 3];
    wheel.slip = a[o + 4];
    wheel.spin = a[4 + w];
    wheel.contact = (flags & (CONTACT << w)) !== 0;
  }
}
