import { Quaternion, Vector3 } from 'three';
import type { VehicleSpec } from '../config/VehicleConfig';
import type { VehicleTelemetry, WheelTelemetry } from '../core/types';

/** A car that stands still with the engine off. For cars that are only shown, not driven. */
export function restingTelemetry(spec: VehicleSpec, steerAngle = 0): VehicleTelemetry {
  const wheel = (): WheelTelemetry => ({ position: new Vector3(), spin: 0.6, suspension: 0, slip: 0, contact: true });
  return {
    spec, id: -1, isPlayer: true, position: new Vector3(), quaternion: new Quaternion(), velocity: new Vector3(), s: 0, d: 0, speed: 0,
    forwardSpeed: 0, lateralSpeed: 0, slipAngle: 0, yawRate: 0, steerAngle, longAccel: 0, latAccel: 0, throttle: 0, brake: 0,
    rpm: 0, gear: 0, grounded: true, airTime: 0, drifting: false, driftDistance: 0, energy: 0, boostLevel: 0, bodyRoll: 0, bodyPitch: 0,
    bodyHeave: 0, aero: 0.35, scraping: 0, rubAhead: 0, rubRight: 0, surface: 'asphalt', wetness: 0, wheels: [wheel(), wheel(), wheel(), wheel()],
  };
}
