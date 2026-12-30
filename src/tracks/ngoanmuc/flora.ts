import { brookBeds, keepClear } from '../../world/landmarks/clear';
import type { FloraPlan, RoadPoint, Site } from '../../world/plans/flora';
import { pick } from '../../world/shaders/foliagePlants';
import { dryforest } from '../../world/shaders/foliageSets/dryforest';
import { dryscrub } from '../../world/shaders/foliageSets/dryscrub';
import { pine } from '../../world/shaders/foliageSets/pine';
import { rainforest } from '../../world/shaders/foliageSets/rainforest';
import { BACK, FRONT } from './floraBeds';
import { bamboo, banks, KEPT_FREE, orchards, palms, SIGHTS, singles, toPipes } from './floraPlaces';
import { landmarks } from './landmarks';
import { streams } from './streams';

const plants = [...pine, ...dryforest, ...pick(dryscrub, 'scrub_thorn', 'scrub_low', 'scrub_bare'), ...pick(rainforest, 'palm_dua')];
export type Plant = (typeof plants)[number]['name'];

/**
 * Three belts the driver falls through: old pines with light between their trunks above 175 m, groups of pines in copper grass
 * down to 90 m, and below them the dry forest of February, rust-red or bare. The fields of the plain begin all at once.
 * Reference: docs/WORLD_NGOANMUC.md, section Plants. The view windows are those of the track.
 */
export const flora: FloraPlan<Plant> = {
  plants,
  sights: SIGHTS,
  keepClear: (path) => [...keepClear(landmarks, path), ...brookBeds(streams), ...KEPT_FREE],
  hues: [
    { share: 0.36, colour: [1, 1, 0.96] }, { share: 0.26, colour: [0.84, 0.93, 0.98] }, { share: 0.18, colour: [1.12, 1.05, 0.82] }, { share: 0.17, colour: [0.74, 0.84, 0.88] },
    // Dying of drought or beetles.
    { share: 0.012, colour: [1.7, 1.0, 0.6], rare: true }, { share: 1, colour: [1, 1, 1] },
  ],
  // Three months without rain.
  tints: { scrub_thorn: [1.3, 1.1, 0.8], scrub_low: [1.45, 1.16, 0.78], straw_tall: [0.96, 0.88, 0.76], bamboo_dry: [0.64, 0.8, 0.74] },

  async compose(kit) {
    const { noise, smooth, path } = kit;
    /** 0 dry forest, 0.5 where the pines thin out, 1 pine forest. The borders wander up and down by some 15 m. */
    const belt = (x: number, y: number, z: number): number => {
      const level = y + 34 * (noise(x * 0.009 + 7, z * 0.009 + 21) - 0.5) + 18 * (noise(x * 0.035 + 1, z * 0.035 + 5) - 0.5);
      return 0.5 * smooth(92, 132, level) + 0.5 * smooth(160, 195, level);
    };
    /** Where the pines of the second belt stand together, three to seven of them. */
    const group = (x: number, z: number): number => smooth(0.58, 0.7, noise(x * 0.031 + 13, z * 0.031 + 47) * 0.72 + noise(x * 0.09 + 3, z * 0.09 + 9) * 0.28);
    /** 0..1: old stands and the lighter places between them. */
    const age = (x: number, z: number): number => noise(x * 0.011 + 3, z * 0.011 + 11) * 0.65 + noise(x * 0.035 + 5, z * 0.035 + 7) * 0.35;
    /** The cut-over slope west of the pipes, open down to the stream of the bowl. */
    const cutOver = (x: number, z: number): number => {
      const { u, v } = toPipes(x, z);
      // Above the upper leg only a strip: there the forest opens in a slot.
      const wide = 18 + 140 * smooth(-14, 6, u);
      return smooth(3, 9, -v) * (1 - smooth(wide, wide * 1.35, -v)) * smooth(-150, -115, u) * (1 - smooth(240, 320, u));
    };
    /** The dark wood east of them. */
    const darkWood = (x: number, z: number): number => {
      const { u, v } = toPipes(x, z);
      return smooth(9, 14, v) * (1 - smooth(110, 180, v)) * smooth(-160, -120, u) * (1 - smooth(110, 160, u));
    };
    const height = kit.profile((s) => path.lookup(path.y, s));

    singles(kit);
    bamboo(kit);
    palms(kit);
    await orchards(kit);

    // The first rows beside the road. Above, trunks like columns on both sides, never in line; the sun is behind them.
    await kit.walk(7101, (from, side, random) => {
      const s = from + 2.4;
      const { open, wall } = kit.at(s, side);
      const y = height(s) + wall;
      const start = kit.start(s, side);
      if (s < 985) {
        // Here the disc of the sun would stand in the picture: no gap.
        const sun = side === 'right' && s > 735 && s < 890;
        // On the grid four cars stand in the picture as well: fewer trees in the second row.
        const second = sun ? 1 : s < 200 ? 0.3 : 0.8;
        if (open < 0.5) {
          for (const [near, far, chance] of [[0.9, 3.4, 1], [4.2, 9, second]] as const) {
            if (random() > chance) continue;
            const r = random();
            const kind: Plant = r < 0.56 ? 'pine_old' : r < 0.93 ? 'pine_tall' : 'pine_mid';
            kit.tree(kind, s + random() * 2.5, side, start + near + random() * (far - near), 0.86 + random() * 0.24, random, { lean: random() * 0.035, gap: 3 });
          }
        }
        return sun ? 2.6 + random() * 2.2 : s < 110 ? 5.6 + random() * 4.2 : 4.6 + random() * 3.6;
      }
      if (open > 0.5) return 9;
      if (y > 172) {
        // The spur and the walls below it: single tall trees that frame the view.
        const r = random();
        kit.tree(r < 0.5 ? 'pine_old' : r < 0.85 ? 'pine_tall' : 'pine_mid', s, side, start + 1.4 + random() * 5, 0.8 + random() * 0.26, random, { lean: random() * 0.03, gap: 3.4 });
        return 9 + random() * 17;
      }
      if (y > 100) {
        const r = random();
        const pines = smooth(105, 165, y) * 0.65;
        const kind: Plant = r < pines ? (random() < 0.6 ? 'pine_tall' : 'pine_mid') : r < pines + 0.25 ? 'dry_tree_b' : r < pines + 0.4 ? 'dry_tree_b2' : y < 145 ? 'dry_tree_a' : 'dry_tree_a2';
        kit.tree(kind, s, side, start + 1.2 + random() * 4.4, 0.78 + random() * 0.3, random, { lean: random() * 0.05, gap: 3 });
        return 8 + random() * 15;
      }
      const r = random();
      const kind: Plant = r < 0.32 ? 'dry_tree_a' : r < 0.5 ? 'dry_tree_a2' : r < 0.8 ? 'dry_tree_b' : 'dry_tree_b2';
      kit.tree(kind, s, side, start + 1 + random() * 4.4, 0.8 + random() * 0.36, random, { lean: 0.02 + random() * 0.06, gap: 2.8 });
      return 5.5 + random() * 8.5;
    });

    const dry = (p: Site, r: number): Plant => {
      // Whole patches have kept their leaves, others have lost them.
      const leaves = smooth(0.36, 0.62, noise(p.x * 0.017 + 31, p.z * 0.017 + 3) * 0.7 + noise(p.x * 0.07 + 11, p.z * 0.07 + 23) * 0.3);
      return r < 0.12 + 0.6 * leaves ? (p.vary < 0.62 ? 'dry_tree_a' : 'dry_tree_a2') : p.vary < 0.62 ? 'dry_tree_b' : 'dry_tree_b2';
    };
    await kit.slopes({
      cover(p) {
        const { x, y, z } = p;
        const b = belt(x, y, z);
        // Trunks per hectare, against what the grid would set if every place of it were taken.
        const old = (x < -780 && y < 262 ? 115 : 235) * (0.55 + 0.6 * smooth(0.3, 0.55, age(x, z)));
        const thin = 26 + 260 * group(x, z);
        const low = 270 * (0.4 + 0.8 * smooth(0.32, 0.6, noise(x * 0.02 + 17, z * 0.02 + 29)));
        let want = b > 0.5 ? thin + (old - thin) * (2 * b - 1) : low + (thin + 80 - low) * 2 * b;
        const cut = cutOver(x, z);
        want += (150 - want) * cut + (330 - want) * darkWood(x, z);
        if (p.s < 230 && p.dist < 110) want *= 0.32 + 0.68 * smooth(130, 230, p.s);
        const cell = p.dist < 120 ? 25 : p.dist < 420 ? 36 : 74;
        // The ground of the dry forest is grass: its trees do not wait for the needles of a closed wood.
        const { u, v } = toPipes(x, z);
        const slot = smooth(18, 26, -v) * (1 - smooth(170, 200, -v)) * smooth(-160, -120, u) * smooth(6, -14, u);
        const loose = Math.max(1 - smooth(0.5, 0.8, b), slot) * (1 - cut);
        return (want * cell * (1 + loose * (1 / Math.max(0.24, p.forest) - 1))) / 7600;
      },
      species(p) {
        const { x, y, z, vary, pick: r } = p;
        // Copses on the plain: green all year, along the water and round the houses.
        if (y < 30 && p.up > 0.985 && (p.dist > 42 || r < 0.35)) return { kind: p.dist > 42 && r < 0.56 ? 'orchard_tree' : r < 0.26 || (r > 0.56 && r < 0.86) ? 'bamboo_dry' : 'palm_dua', size: 0.8 + 0.5 * vary, sink: 0, sky: 0.8 };
        const big = p.grow > 1.2 ? 1.12 : 1;
        if (r > 0.1 && cutOver(x, z) > 0.4) return { kind: 'pine_young', size: 0.3 + 0.34 * vary, sink: 0, sky: 1 };
        const b = belt(x, y, z);
        const needles = 1.7 * b - 0.35 + (b < 0.9 ? 0.5 * group(x, z) : 0);
        if (noise(x * 0.21 + 5, z * 0.21 + 77) * 0.35 + r * 0.65 > needles) return { kind: dry(p, (r * 7.3) % 1), size: (0.76 + 0.42 * vary) * p.grow, sink: 0.01, sky: 1 };
        const a = age(x, z);
        const kind: Plant = r < 0.01 ? 'pine_dead' : a > 0.4 || b < 0.9 ? (r < 0.5 ? 'pine_old' : r < 0.84 ? 'pine_tall' : 'pine_mid') : r < 0.3 ? 'pine_tall' : r < 0.72 ? 'pine_mid' : 'pine_young';
        // Their feet stay visible, so they are hardly sunk.
        return { kind, size: (kind === 'pine_young' ? 0.5 + 0.7 * vary : 0.8 + 0.32 * vary) * big, sink: 0.02, sky: 1 - 0.3 * p.forest };
      },
      // Below a free view: young trees and thorn bushes, as high as the view allows.
      under: (p, free) => (free < 1.2 ? null : belt(p.x, p.y, p.z) > 0.55 ? (free > 1.8 && p.vary < 0.6 ? 'pine_young' : null) : p.vary < 0.7 ? 'scrub_thorn' : null),
      spacing: 1,
    });

    await kit.scrub({
      cover: (p) => (p.up > 0.996 && p.y < 26 ? 0 : 1),
      // Grass everywhere under open woods, not thickets with meadow between them.
      closed: (p) => 0.34 + 0.66 * smooth(0.3, 0.62, noise(p.x * 0.06 + 23, p.z * 0.06 + 2)),
      spacing: 0.92,
      shrub(p, far) {
        const b = belt(p.x, p.y, p.z);
        const mix = noise(p.x * 0.05 + 5, p.z * 0.05 + 19);
        const r = p.pick;
        if (b > 0.75) {
          const shade = p.forest * (1 - cutOver(p.x, p.z));
          // Only kinds with a picture are seen this far away.
          if (far) return mix > 0.66 ? 'heath' : 'straw_tall';
          if (shade > 0.45) return mix > 0.52 ? (r < 0.8 ? 'bracken' : 'bracken_low') : r < 0.55 ? 'needles' : r < 0.85 ? 'straw_tall' : 'heath';
          return r < 0.86 ? 'straw_tall' : r < 0.94 ? 'heath' : 'bracken_low';
        }
        const thorn = smooth(0.75, 0.2, b);
        if (far) return mix > 0.72 - 0.2 * thorn ? (r < 0.45 ? 'scrub_bare' : 'scrub_thorn') : r < 0.12 * thorn ? 'scrub_bare' : 'straw_tall';
        if (mix > 0.66 - 0.16 * thorn) return r < 0.42 ? 'scrub_thorn' : r < 0.72 ? 'scrub_low' : 'scrub_bare';
        return r < 0.62 ? 'straw_tall' : r < 0.8 ? (b < 0.4 ? 'litter_dry' : 'straw') : 'scrub_low';
      },
      mat: (p) => (belt(p.x, p.y, p.z) > 0.3 || p.pick < 0.55 ? 'straw_tall' : 'scrub_thorn'),
      tuft: (p) => ({ kind: p.pick < 0.6 ? 'straw' : p.pick < 0.78 ? 'tussock' : belt(p.x, p.y, p.z) > 0.7 ? 'needles' : 'litter_dry', size: 0.8 + 0.6 * p.vary }),
    });

    banks(kit);

    /** How much of the forest floor lies beside the road here: 1 above the first hairpin, 0 where dust and straw begin. */
    const wood = (s: number): number => 1 - smooth(950, 1050, s);
    const dusty = (s: number): number => smooth(1500, 2500, s);
    await kit.verges({
      lanes: [
        {
          beds: FRONT, length: [4, 12],
          weights({ s, open, wall }: RoadPoint): Record<string, number> {
            const w = wood(s);
            const d = dusty(s);
            return {
              needles: w * (1.1 - 0.6 * open), bracken: w * (wall > 0.4 ? 1.2 : 0.55), copper: (0.55 + 0.75 * open) * (1 - 0.35 * d) * (1 - 0.35 * w), straw: 0.7 + 0.3 * d,
              dust: 0.8 * d, thorn: 0.6 * d * (1 - 0.5 * open),
            };
          },
        },
        {
          beds: BACK, length: [6, 16],
          weights({ s, open }: RoadPoint): Record<string, number> {
            const w = wood(s);
            const d = dusty(s);
            return { needles: w * (1 - 0.6 * open), bracken: w * (1 - 0.4 * open), copper: (0.6 + 0.8 * open) * (1 - 0.4 * w), straw: 0.4 + 0.5 * d, thorn: d * (0.8 - 0.4 * open), bare: d * (0.8 - 0.5 * open) };
          },
        },
      ],
      behind({ s }, random) {
        const r = random();
        return s < 1000 ? (r < 0.3 ? 'needles' : r < 0.5 ? 'bracken_low' : r < 0.6 ? 'straw' : null) : r < 0.4 ? 'straw' : r < 0.52 ? 'straw_tall' : r < 0.62 ? 'litter_dry' : null;
      },
    });
    // Ferns and grass in the joints of cuts and walls, tufts in the silted drain.
    await kit.walls({ ferns: 'tussock', weeds: ['tussock', 'straw'], lush: (s) => 0.4 * wood(s) });
  },
};
