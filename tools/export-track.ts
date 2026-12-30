/**
 * Writes the sampled centreline of the tracks to public/tracks/<id>.json for Blender and the terrain bake.
 *   npx tsx tools/export-track.ts [track id ...] [--out public/tracks]
 * Without names all tracks. A file that would not change is left alone. Prints the road at its bends and zone borders.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { TRACKS } from '../src/config/GameConfig';
import { RoadPath } from '../src/world/RoadPath';

const args = process.argv.slice(2);
const flag = args.indexOf('--out');
const [, out = 'public/tracks'] = flag < 0 ? [] : args.splice(flag, 2);
const unknown = args.filter((id) => !TRACKS.some((t) => t.id === id));
if (unknown.length) throw new Error(`Unknown track ${unknown.join(', ')}. There are: ${TRACKS.map((t) => t.id).join(', ')}`);

mkdirSync(out, { recursive: true });
for (const def of TRACKS.filter((t) => !args.length || args.includes(t.id))) {
  const file = `${out}/${def.id}.json`;
  const before = existsSync(file) ? readFileSync(file, 'utf8') : null;
  const p = new RoadPath(def);
  const r = (a: Float64Array, k = 1e4): number[] => Array.from(a, (v) => Math.round(v * k) / k);
  const data = {
    id: def.id,
    length: def.length,
    sMin: p.sMin,
    sMax: p.sMax,
    ds: p.ds,
    axes: 'x east, y up, z south; heading 0 = -z, positive = left',
    x: r(p.x),
    y: r(p.y),
    z: r(p.z),
    heading: r(p.heading, 1e6),
    curvature: r(p.curvature, 1e7),
    grade: r(p.grade, 1e5),
    bank: r(p.bank, 1e6),
    halfLeft: r(p.halfLeft, 1e3),
    halfRight: r(p.halfRight, 1e3),
    shoulder: def.shoulder,
    wallLeft: Array.from(p.x, (_, i) => Math.round(p.wallHeight(p.sMin + i, 'left') * 100) / 100),
    wallRight: Array.from(p.x, (_, i) => Math.round(p.wallHeight(p.sMin + i, 'right') * 100) / 100),
    zones: def.zones,
    barriers: def.barriers,
    ramps: def.ramps,
    checkpoints: def.checkpoints,
    // Corridors that stay free, left out where a track has none.
    views: def.views,
    // Left out where the road never leaves the ground.
    bridges: def.bridges,
    // Aerial cameras: the land they see gets a finer mesh. A file that was written without them stays without them.
    intro: before === null || 'intro' in JSON.parse(before) ? def.intro.map(({ eye, target }) => ({ eye, target })) : undefined,
  };
  const text = JSON.stringify(data);
  const same = before === text;
  if (!same) writeFileSync(file, text);

  const deg = 180 / Math.PI;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < p.count; i++) {
    minX = Math.min(minX, p.x[i]); maxX = Math.max(maxX, p.x[i]);
    minZ = Math.min(minZ, p.z[i]); maxZ = Math.max(maxZ, p.z[i]);
  }
  console.log(`\n${def.id}: ${p.count} samples  x ${minX.toFixed(0)}..${maxX.toFixed(0)}  z ${minZ.toFixed(0)}..${maxZ.toFixed(0)}  ${same ? 'unchanged' : `written to ${file}`}`);
  const stations = new Set([p.sMin, 0, def.length, p.sMax, ...def.zones.map((z) => z.from), ...def.bends.map((b) => Math.round((b.from + b.to) / 2))]);
  for (const s of [...stations].sort((a, b) => a - b)) {
    const q = p.sampleAt(s);
    console.log(
      `s ${String(s).padStart(5)}  x ${q.x.toFixed(0).padStart(5)}  y ${q.y.toFixed(1).padStart(6)}  z ${q.z.toFixed(0).padStart(6)}  hdg ${(q.heading * deg).toFixed(0).padStart(5)}  R ${Math.abs(q.curvature) > 1e-6 ? (1 / Math.abs(q.curvature)).toFixed(0) : '-'}  bank ${(q.bank * deg).toFixed(1)}  grade ${(q.grade * 100).toFixed(1)}%`,
    );
  }
  // Clearance between parts of the road that are far apart along it.
  let worst = Infinity, wi = 0, wj = 0;
  for (let i = 0; i < p.count; i += 3) for (let j = i + 90; j < p.count; j += 3) {
    const q = Math.hypot(p.x[i] - p.x[j], p.z[i] - p.z[j]);
    if (q < worst) { worst = q; wi = p.sMin + i; wj = p.sMin + j; }
  }
  console.log(`closest separate legs: ${worst.toFixed(1)} m between s=${wi} and s=${wj}`);
}
