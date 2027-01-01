import { Euler, Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Move } from '../../src/config/VehicleConfig';
import { along, moveParts, MOVE_COUNT, type Drives } from '../../src/vehicle/materials/moves';

const out = Array.from({ length: MOVE_COUNT }, () => new Matrix4());
const drives = (d: Partial<Drives>): Drives => ({ brake: 0, boost: 0, speed: 0, steer: 0, ...d });

describe('parts that move', () => {
  it('carry a wing exactly where a hinge of its own would', () => {
    const at = new Vector3(0, 0.95, 1.9);
    const wing: Move = { node: 'Spoiler', by: 'brake', rise: [0, 0.13, 0], tilt: -0.24 };
    for (const brake of [0, 0.35, 1]) {
      moveParts([{ move: wing, at, side: 1 }], drives({ brake }), out);
      const hinge = new Matrix4().makeRotationFromEuler(new Euler(-0.24 * brake, 0, 0)).setPosition(at.x, at.y + 0.13 * brake, at.z);
      const p = new Vector3(0.7, 0.98, 2.1);
      const wanted = p.clone().sub(at).applyMatrix4(hinge);
      expect(p.applyMatrix4(out[0]).distanceTo(wanted)).toBeLessThan(1e-9);
    }
  });

  it('move in pairs like mirror images', () => {
    const cheek: Move = { node: 'Cheek', by: 'boost', axis: [0.1, 1, 0.2], tilt: 0.3, rise: [0.05, 0.01, 0] };
    const right = new Vector3(0.8, 0.5, -1.4);
    const left = new Vector3(-0.8, 0.5, -1.4);
    moveParts([{ move: cheek, at: right, side: 1 }, { move: cheek, at: left, side: -1 }], drives({ boost: 0.8 }), out);
    const a = new Vector3(0.9, 0.55, -1.0).applyMatrix4(out[0]);
    const b = new Vector3(-0.9, 0.55, -1.0).applyMatrix4(out[1]);
    expect(new Vector3(-b.x, b.y, b.z).distanceTo(a)).toBeLessThan(1e-9);
    expect(a.distanceTo(new Vector3(0.9, 0.55, -1.0))).toBeGreaterThan(0.05);
  });

  it('follow one another, and rest at both ends of their way', () => {
    const rows = [0, 0.2, 0.4].map((late) => along(0.5, late, 0.6));
    expect(rows[0]).toBeGreaterThan(rows[1]);
    expect(rows[1]).toBeGreaterThan(rows[2]);
    expect(along(0, 0.2, 0.6)).toBe(0);
    expect(along(1, 0.4, 0.6)).toBe(1);
    expect(along(1, 0.3)).toBe(1);
  });
});
