import { Vector3, type BufferAttribute } from 'three';
import { describe, expect, it } from 'vitest';
import { NgoanMuc } from '../../src/tracks/NgoanMuc';
import { BEHIND_WALL, abutment, deck, firmGround } from '../../src/world/road/bridges';
import { MeshBuilder } from '../../src/world/road/MeshBuilder';
import { RoadPath } from '../../src/world/RoadPath';

const path = new RoadPath(NgoanMuc);
const bridge = NgoanMuc.bridges![1];
const middle = (bridge.from + bridge.to) / 2;

/** Triangles whose front does not look where their normals point. */
function turnedAway(out: MeshBuilder): number {
  const g = out.build();
  const [at, normal, index] = [g.getAttribute('position'), g.getAttribute('normal'), g.getIndex()!];
  const v = (i: number, a = at): Vector3 => new Vector3().fromBufferAttribute(a as BufferAttribute, index.getX(i));
  let wrong = 0;
  for (let i = 0; i < index.count; i += 3) {
    const face = v(i + 1).sub(v(i)).cross(v(i + 2).sub(v(i)));
    if (face.length() > 1e-5 && face.dot(v(i, normal as BufferAttribute)) < 0) wrong++;
  }
  return wrong;
}

describe('bridges of a track', () => {
  it('are found by road coordinates, along their skew', () => {
    expect(path.bridgeAt(middle)).toBe(bridge);
    expect(path.bridgeAt(bridge.from - 1)).toBeNull();
    expect(path.bridgeAt(bridge.from - 1, 0, 2)).toBe(bridge);
    expect(path.bridgeAt(bridge.from + 0.2, 7)).toBeNull();
  });

  it('look for firm ground behind an upright wall', () => {
    expect(firmGround(path, bridge.from - 2, 0)).toBeCloseTo(bridge.from - BEHIND_WALL);
    expect(firmGround(path, bridge.to + 2, 0)).toBeCloseTo(bridge.to + BEHIND_WALL);
    expect(firmGround(path, bridge.to + 9, 0)).toBe(bridge.to + 9);
  });

  it('draw a slab that hangs below the road from wall to wall', () => {
    const out = new MeshBuilder();
    const stations = Array.from({ length: 20 }, (_, i) => bridge.from - 3 + i);
    deck(out, path, bridge, stations, bridge.from - 3, bridge.from + 16);
    const at = out.build().getAttribute('position');
    expect(at.count).toBeGreaterThan(80);
    expect(turnedAway(out)).toBe(0);
    for (let i = 0; i < at.count; i++) {
      const n = path.nearest(at.getX(i), at.getZ(i), 40)!;
      expect(n.s).toBeGreaterThan(bridge.from - 3);
      expect(n.s).toBeLessThan(bridge.to + 3);
      const below = path.surfaceY(n.s, n.d) - at.getY(i);
      expect(below).toBeGreaterThan(-0.05);
      expect(below).toBeLessThan(1.1);
    }
  });

  it.each(['from', 'to'] as const)('stand on walls that reach from the trench up to the ground beside the road: %s', (end) => {
    const out = new MeshBuilder();
    const road = path.sampleAt(bridge[end]).y;
    abutment(out, path, bridge, end, (side) => [0.3, 1, 1.9, 3, 4.2, 5.6].map((o) => {
      const d = side * (7.1 + o);
      const p = { x: 0, y: 0, z: 0 };
      path.toWorld(bridge[end] + bridge.skew! * d, d, p);
      return { d, at: p };
    }), () => road - 6);
    const at = out.build().getAttribute('position');
    let low = Infinity, high = -Infinity;
    for (let i = 0; i < at.count; i++) {
      low = Math.min(low, at.getY(i));
      high = Math.max(high, at.getY(i));
      expect(Number.isFinite(at.getX(i) + at.getY(i) + at.getZ(i))).toBe(true);
    }
    expect(turnedAway(out)).toBe(0);
    expect(low).toBeLessThan(road - 6.5);
    expect(high).toBeLessThan(road + 2);
  });
});
