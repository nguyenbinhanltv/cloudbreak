import type { BufferAttribute, Mesh, Object3D } from 'three';
import type { TerraceMap } from './terraceData';

const CELL = 8;

/**
 * Height of the land as it is drawn. Its triangles follow the measured land with an error that grows with the distance to
 * the road, up to two metres on the upper slopes, and a bund that ends on the measured land would leave a slit below them.
 * Only beside the edge of the modelled fields; elsewhere, and where no triangle lies, the measured land answers.
 */
export function drawnLand(terrain: Object3D | undefined, map: TerraceMap, drawn: (field: number) => boolean, land: (x: number, z: number) => number): (x: number, z: number) => number {
  const first = terrain?.children.find((c) => c.name.startsWith('terrain_')) as Mesh | undefined;
  if (!first?.geometry.index) return land;
  // All pieces share their corners and one list of triangles.
  const p = (first.geometry.getAttribute('position') as BufferAttribute).array as Float32Array;
  const index = first.geometry.index.array as Uint32Array;
  const nx = Math.ceil((map.nx * map.cell) / CELL);
  const nz = Math.ceil((map.nz * map.cell) / CELL);
  const step = CELL / map.cell;
  const some = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      let inside = 0;
      let all = 0;
      for (let v = 0; v <= step; v++) {
        for (let u = 0; u <= step; u++) {
          all++;
          if (drawn(map.field[Math.min(map.nz - 1, j * step + v) * map.nx + Math.min(map.nx - 1, i * step + u)])) inside++;
        }
      }
      some[j * nx + i] = inside === 0 ? 0 : inside === all ? 1 : 2;
    }
  }
  const start = new Uint32Array(nx * nz + 1);
  const each = (visit: (cell: number, t: number) => void): void => {
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
      const i0 = Math.max(0, Math.floor((Math.min(p[a], p[b], p[c]) - map.x0) / CELL));
      const i1 = Math.min(nx - 1, Math.floor((Math.max(p[a], p[b], p[c]) - map.x0) / CELL));
      const j0 = Math.max(0, Math.floor((Math.min(p[a + 2], p[b + 2], p[c + 2]) - map.z0) / CELL));
      const j1 = Math.min(nz - 1, Math.floor((Math.max(p[a + 2], p[b + 2], p[c + 2]) - map.z0) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (some[j * nx + i] === 2) visit(j * nx + i, t);
    }
  };
  each((cell) => start[cell + 1]++);
  for (let k = 0; k < nx * nz; k++) start[k + 1] += start[k];
  const fill = start.slice();
  const list = new Uint32Array(start[nx * nz]);
  each((cell, t) => { list[fill[cell]++] = t; });

  return (x, z) => {
    const i = Math.floor((x - map.x0) / CELL);
    const j = Math.floor((z - map.z0) / CELL);
    if (i < 0 || j < 0 || i >= nx || j >= nz) return land(x, z);
    for (let k = start[j * nx + i]; k < start[j * nx + i + 1]; k++) {
      const [a, b, c] = [index[list[k]] * 3, index[list[k] + 1] * 3, index[list[k] + 2] * 3];
      const [ux, uz, vx, vz] = [p[b] - p[a], p[b + 2] - p[a + 2], p[c] - p[a], p[c + 2] - p[a + 2]];
      const area = ux * vz - uz * vx;
      if (Math.abs(area) < 1e-6) continue;
      const u = ((x - p[a]) * vz - (z - p[a + 2]) * vx) / area;
      const v = (ux * (z - p[a + 2]) - uz * (x - p[a])) / area;
      if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
      return p[a + 1] + u * (p[b + 1] - p[a + 1]) + v * (p[c + 1] - p[a + 1]);
    }
    return land(x, z);
  };
}
