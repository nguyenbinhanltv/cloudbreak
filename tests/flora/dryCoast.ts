import type { Object3D } from 'three';
import doc from '../../docs/WORLD_VINHHY.md?raw';
import { VinhHy } from '../../src/tracks/VinhHy';
import { clamp01, smooth, valueNoise } from '../../src/world/road/noise';
import type { RoadPath } from '../../src/world/RoadPath';
import { lineDistance } from '../../src/world/shaders/foliageField';
import { blend, inside, linesOf, pointsOf, sectionOf, SketchTerrain, type Sketch } from './sketchLand';

/** Vĩnh Hy on a land sketched from its document: /dev/flora.html?plan=/tests/flora/dryCoast.ts&weather=tropical-noon */
export const track = VinhHy;
export { flora } from '../../src/tracks/vinhhy/flora';
export const start = 60;

const coast = sectionOf(doc, 'Coast').split('\n').filter((l) => l.startsWith('- **')).flatMap((l) => pointsOf(l.slice(l.lastIndexOf(': (') + 2)));
const outline = [...coast, [1300, 9000], [-9000, 9000], [-9000, -6400]];
const land = sectionOf(doc, 'Land');
const lines = linesOf(land);
const plain = pointsOf(land.split('**Flat ground:**')[1].split(';')[0]);
const brook = lines.get('lo_o')!.map(([x, z]) => [x, z] as const);
const beaches = ([[[56, 1256], [-5, 1274], [-46, 1335], [-10, 1388], [78, 1386]], [[430, 3540], [500, 3590], [600, 3618], [720, 3612], [850, 3570], [980, 3495]], [[325, 2262], [365, 2248], [405, 2234]], [[-14, 2543], [-50, 2609], [-60, 2689]], [[-52, 2996], [-62, 3034], [-52, 3068]]] as const);

const sketch: Sketch = {
  box: [-1100, 1420, -420, 3960],
  lines: lines.values(),
  level(x, z) {
    if (inside(plain, x, z)) return 8.4 + 0.02 * Math.max(0, lineDistance([[-36, 3156], [112, 3282], [370, 3503]], x, z) - 9);
    return inside(outline, x, z) ? NaN : -2.5;
  },
  masks(x, y, z, up, out) {
    const sand = Math.min(...beaches.map((b) => lineDistance(b, x, z)));
    const village = inside(plain, x, z);
    out.sand = Math.max(1 - smooth(20, 28, sand), village ? 0.45 : 0);
    out.rock = Math.max(smooth(0.66, 0.82, valueNoise(x * 0.028 + 1, z * 0.028 + 3) * 0.7 + valueNoise(x * 0.11, z * 0.11) * 0.3), 1 - smooth(0.62, 0.74, up)) * (1 - out.sand);
    const share = 0.34 + 0.3 * smooth(20, 150, y) + 0.3 * smooth(150, 260, y);
    const n = valueNoise(x * 0.034 + 9, z * 0.034 + 4) * 0.5 + valueNoise(x * 0.11 + 7, z * 0.11 + 53) * 0.5;
    out.forest = village ? 0.05 : smooth(0.72 - share * 0.5, 0.92 - share * 0.5, n) * (1 - out.rock) * (1 - out.sand) * smooth(3, 14, y);
    out.flow = 1 - smooth(6, 22, lineDistance(brook, x, z));
  },
  colour(x, y, z, { forest, rock, sand }) {
    if (y < 0) return [0.03, 0.2, 0.24];
    const grit = blend([0.44, 0.34, 0.2], [0.33, 0.27, 0.11], valueNoise(x * 0.05, z * 0.05) * 1.6 - 0.4);
    return blend(blend(blend(grit, [0.12, 0.13, 0.05], forest * 0.8), [0.5, 0.38, 0.24], rock * 0.8), [0.66, 0.54, 0.36], clamp01(sand * 1.2));
  },
};

export const createTerrain = (path: RoadPath): SketchTerrain => new SketchTerrain(path, sketch);
export const createGround = (_: RoadPath, terrain: SketchTerrain): Object3D => terrain.ground();
