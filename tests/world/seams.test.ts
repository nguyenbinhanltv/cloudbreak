import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { TRACKS } from '../../src/config/GameConfig';
import { arriving, farPlants } from '../../src/world/VegetationSystem';
import { EdgeSweep, type SideSign } from '../../src/world/road/EdgeSweep';
import { concreteWall } from '../../src/world/road/highWalls';
import { MeshBuilder } from '../../src/world/road/MeshBuilder';
import { RoadPath } from '../../src/world/RoadPath';

describe('plants far away', () => {
  it('are all there before the first mesh of their cell appears, and come in without a step', () => {
    const [meshes, horizon] = [130, 1150];
    for (const all of [60, 120]) {
      const shown = (away: number): number => {
        const few = farPlants(all, away + 20, horizon);
        const rest = arriving(away, meshes);
        // Whole plants, the one that is half there, and the others, all equally faint.
        return Math.floor(few) + Math.max(few % 1, rest) + rest * (all - Math.floor(few) - 1);
      };
      expect(shown(meshes)).toBeCloseTo(all, 5);
      expect(shown(meshes * 2)).toBeLessThan(all);
      // At 80 m/s a frame is 1.4 m.
      for (let away = meshes; away < 900; away += 1.4) expect(shown(away) - shown(away + 1.4), `${all} plants at ${away}`).toBeLessThan(all * 0.025 + 0.02);
    }
  });
});

describe('a wall of concrete panels', () => {
  const path = new RoadPath(TRACKS.find((t) => t.id === 'ngoanmuc')!);

  it.each([[1590, 1650, 1], [1896, 1950, -1]] as const)('has no gap to look through between two panels, s %i to %i', (from, to, side) => {
    const out = new MeshBuilder();
    const stations = Array.from({ length: (to - from) / 2 + 1 }, (_, i) => from + i * 2);
    concreteWall(out, { sweeper: new EdgeSweep(path), side: side as SideSign, stations, look: { concreteWall: 'panels' }, detail: 'far', back: () => 0 });
    const g = out.build();
    const [position, index] = [g.attributes.position, g.index!];
    // Triangles that look along the road are the edges of panels.
    const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
    let edges = 0;
    const heading = new Vector3();
    for (let t = 0; t < index.count; t += 3) {
      a.fromBufferAttribute(position, index.getX(t));
      b.fromBufferAttribute(position, index.getX(t + 1)).sub(a);
      c.fromBufferAttribute(position, index.getX(t + 2)).sub(a);
      const normal = b.cross(c);
      if (normal.length() < 1e-7) continue;
      const s = path.nearest(a.x, a.z, 200)!.s;
      const h = path.lookup(path.heading, s);
      heading.set(-Math.sin(h), 0, -Math.cos(h));
      if (Math.abs(normal.normalize().dot(heading)) > 0.95) edges++;
    }
    // Between two panels one edge of three pieces, six triangles, except where both happen to stand in line.
    const joints = Math.floor(to / 3) - Math.ceil((from + 0.01) / 3) + 1;
    expect(edges / 6).toBeGreaterThan(joints * 0.95);
    expect(edges / 6).toBeLessThanOrEqual(joints);
  });
});
