import type { FloraPlan, Site } from '../../world/plans/flora';
import { brookBeds, keepClear } from '../../world/landmarks/clear';
import { pick } from '../../world/shaders/foliagePlants';
import { rainforest } from '../../world/shaders/foliageSets/rainforest';
import { terraces } from '../../world/shaders/foliageSets/terraces';
import { BRIDGES } from './bridges';
import { BACK, FRONT } from './floraBeds';
import { bambooOfTheBrooks, bambooOfTheVillages, bananas, FIELDS, fieldRoom, hawthorns, inGrove, maize, singleTrees, SLIPS, vault } from './floraPlaces';
import { landmarks } from './landmarks';
import { streams } from './streams';
import { SUN_GAPS, VAULT } from './vault';
import { HAMLET_1, HAMLET_2, LIM, NEP, OVER_THE_BROOK, type House } from './villages';

const plants = [
  ...pick(terraces, 'tre_A', 'tre_B', 'tre_vom', 'truc_A', 'thong_A', 'thong_B', 'son_tra', 'lau_bong', 'cuc_dai', 'ngo'),
  ...pick(rainforest, 'tree_de', 'tree_rang', 'tree_soi', 'tree_deo', 'banana_A', 'banana_B', 'bush_A', 'bush_B', 'fern_bush', 'fern_wall', 'reed_B', 'grass_A', 'grass_B', 'weed'),
];
export type Plant = (typeof plants)[number]['name'];

/** The bank between the start and the houses of Nếp: mown, so that the village stands in full view of the grid. */
const atNep = (s: number, d: number): boolean => s > -160 && s < 92 && d > 0 && d < 34;
const at = (houses: readonly House[]): [number, number][] => houses.map(([, x, z]) => [x, z]);

/**
 * Everything that is not rice: bamboo, the pines of the ridges, hill forest, shrub and grass, gardens and verges. The fields plant
 * themselves (`cropPlan.ts`). Reference: docs/WORLD_KHAUPHA.md, sections 4 and 5. The view windows are those of the track.
 */
export const flora: FloraPlan<Plant> = {
  plants,
  sunGaps: SUN_GAPS,
  keepClear: (path) => [
    ...keepClear(landmarks, path), ...brookBeds(streams), FIELDS,
    // Beside the deck of a bridge there is only air.
    ...BRIDGES.flatMap(({ from, to }) => (['left', 'right'] as const).map((side) => ({ shape: 'verge', side, from: from - 1, to: to + 1, far: 5.6 }) as const)),
  ],
  // Late September: the hill forest is a dusty green, some crowns have begun to turn.
  hues: [
    { share: 0.3, colour: [1, 1, 0.9] }, { share: 0.2, colour: [0.86, 0.95, 0.9] }, { share: 0.17, colour: [1.14, 1.03, 0.74] }, { share: 0.13, colour: [0.76, 0.84, 0.84] },
    { share: 0.1, colour: [1.24, 1.12, 0.72] }, { share: 0.018, colour: [1.5, 1.06, 0.56], rare: true }, { share: 1, colour: [1, 1, 0.94] },
  ],
  tints: {
    // The end of the dry second half of September: straw comes into the grass, the shrubs lose their wet gloss.
    grass_A: [1.42, 1.1, 0.5], grass_B: [1.18, 1.05, 0.66], weed: [1.1, 1.02, 0.72], reed_B: [1.2, 1.06, 0.66], bush_A: [1.06, 1, 0.76], bush_B: [1.12, 1.02, 0.74],
    // The low sun is yellow enough; the leaves themselves are green.
    tre_vom: [0.68, 0.95, 1.1], tre_A: [0.72, 0.96, 1.08], tre_B: [0.76, 1, 1.05], truc_A: [0.74, 0.98, 1.05],
    // Red trunks would shine through the haze of the far slopes.
    thong_A: [0.58, 0.92, 0.95], thong_B: [0.7, 0.96, 0.95],
    fern_bush: [1.12, 1.02, 0.74], tree_de: [1.02, 1, 0.84], tree_rang: [1.06, 1, 0.8], tree_soi: [1.08, 1.02, 0.78], tree_deo: [1.1, 1.02, 0.8],
  },

  async compose(kit) {
    const { smooth, noise } = kit;
    vault(kit);
    singleTrees(kit);
    bambooOfTheVillages(kit);
    bambooOfTheBrooks(kit);
    hawthorns(kit, at([...HAMLET_1, ...HAMLET_2]));
    bananas(kit, at([...NEP, ...OVER_THE_BROOK, ...LIM]));
    await maize(kit);

    const patch = (p: Site): number => noise(p.x * 0.017 + 13, p.z * 0.017 + 7);
    /** The hill in the middle carries nothing but pines, in stands with grass between them; the ridges above both walls end in pines too. */
    const onHill = (p: Site): boolean => p.x > 90 && p.x < 440 && p.z > -1200 && p.z < 260;
    const pines = (p: Site): number => (onHill(p) ? 1 : smooth(178, 215, p.y + 26 * (patch(p) - 0.5)));
    await kit.slopes({
      // Pines stand apart, one on 30 square metres; the broad-leaved forest is closed.
      cover: (p) => (inGrove(p.s, p.dist) || atNep(p.s, p.d) ? 0 : onHill(p) ? 0.92 : 0.98 - 0.4 * pines(p)) * smooth(38, 52, Math.hypot(p.x - 34, p.z + 1236)),
      species(p, random) {
        const r = p.pick;
        const size = p.grow * (0.8 + p.vary * 0.4);
        const high = pines(p);
        if (r * 0.999 < high) {
          // Young trees stand at the edge of a stand and in its gaps.
          const edge = onHill(p) ? 1 - p.forest : 0.25;
          const young = random() < 0.12 + 0.75 * edge;
          return { kind: young ? 'thong_B' : 'thong_A', size: size * (young ? 0.95 : 0.98), sink: onHill(p) ? 0.02 : 0.1, sky: 1 - 0.35 * p.forest };
        }
        const mix = patch(p) + p.flow * 0.2;
        const q = random();
        // Bamboo runs up the hollows between the fields.
        if (mix > 0.72 && q < 0.3) return { kind: 'tre_B', size: size * 1.1, sink: 0.12, sky: 0.7 };
        const kind: Plant = mix > 0.55 ? (q < 0.42 ? 'tree_rang' : q < 0.7 ? 'tree_deo' : 'tree_soi') : mix < 0.4 ? (q < 0.45 ? 'tree_deo' : q < 0.75 ? 'tree_de' : 'tree_soi')
          : q < 0.3 ? 'tree_de' : q < 0.55 ? 'tree_rang' : q < 0.82 ? 'tree_deo' : 'tree_soi';
        return { kind, size: size * 0.9, sink: 0.14 + 0.22 * random(), sky: 1 - 0.55 * p.forest };
      },
      under: (p, free) => (free < 4 ? null : free > 9 ? 'tree_deo' : p.pick < 0.5 ? 'tree_soi' : 'bush_A'),
      spacing: 1.06,
    });

    // Shrub and grass wherever there is neither field nor forest.
    const slip = (p: Site): boolean => SLIPS.some((o) => Math.hypot(p.x - o.at[0], p.z - o.at[1]) < o.radius);
    await kit.scrub({
      closed: (p) => (atNep(p.s, p.d) ? 0 : 1) * smooth(0.5, 0.78, noise(p.x * 0.045 + 5, p.z * 0.045 + 19) + 0.35 * p.flow + 0.2 * p.forest) * (1 - 0.7 * smooth(-5, -1, fieldRoom(p.x, p.z))),
      spacing: 1.08,
      shrub(p, far) {
        const r = p.pick;
        const mix = noise(p.x * 0.05 + 15, p.z * 0.05 + 9) + p.flow * 0.25;
        if (slip(p)) return r < 0.7 ? 'lau_bong' : 'bush_B';
        if (far) return mix > 0.62 || r > 0.72 ? 'lau_bong' : 'bush_A';
        if (p.flow > 0.6 && r < 0.4) return 'reed_B';
        if (mix > 0.6) return r < 0.62 ? 'lau_bong' : r < 0.85 ? 'bush_B' : 'grass_A';
        return r < 0.42 ? 'bush_A' : r < 0.8 ? 'bush_B' : r < 0.9 ? 'lau_bong' : 'fern_bush';
      },
      tuft(p, free) {
        const r = p.pick;
        if (r < 0.07 && free > 0.6) return { kind: 'cuc_dai', size: 0.8 + 0.5 * p.vary };
        if (r < 0.12 && free > 1.6 && noise(p.x * 0.03 + 31, p.z * 0.03) > 0.5) return { kind: 'lau_bong', size: Math.min(1.05, free / 1.95) };
        return { kind: r < 0.72 ? 'grass_A' : 'grass_B', size: 0.85 + 0.75 * p.vary };
      },
    });

    /** 1 inside the vault, 0 as soon as it ends: behind its last clump there is nothing for fifty metres. */
    const shade = (s: number): number => smooth(VAULT.from - 14, VAULT.from + 6, s) * (1 - smooth(VAULT.to - 4, VAULT.to, s));
    const bare = (s: number): number => smooth(VAULT.to - 4, VAULT.to, s) * (1 - smooth(1368, 1376, s));
    await kit.verges({
      lanes: [
        {
          beds: FRONT,
          length: [4, 12],
          weights({ s, side, open, wall }): Record<string, number> {
            // The rim of the bowl: nothing above the parapet.
            if ((side === 'right' && s > 1322 && s < 1892) || bare(s) > 0.5) return { turf: 1 };
            if (side === 'right' && atNep(s, 8)) return { grass: 1, daisies: 0.8, plumes: 0.1 };
            const v = shade(s);
            const bank = smooth(0.6, 1.2, wall) * (1 - smooth(3, 4.5, wall));
            const fields = smooth(2880, 2920, s) + (side === 'left' ? 1 - smooth(420, 440, s) : 0);
            return {
              grass: (0.9 + open * 0.3) * (1 - 0.75 * v), daisies: (0.35 + 0.65 * fields) * (1 - v), plumes: (0.3 + 0.75 * bank - 0.16 * open - 0.12 * fields) * (1 - v),
              ferns: 1.3 * v + 0.06, shrubs: (0.34 - 0.3 * fields - 0.2 * open) * (1 - 0.6 * v),
            };
          },
        },
        {
          beds: BACK,
          length: [6, 16],
          weights({ s, side, open, wall }): Record<string, number> {
            if ((side === 'right' && s > 1322 && s < 1892) || bare(s) > 0.5) return { meadow: 1 };
            if (side === 'right' && atNep(s, 8)) return { meadow: 1 };
            const v = shade(s);
            return { meadow: (0.8 + 0.5 * open) * (1 - v), plumes: (0.45 + 0.4 * smooth(0.6, 1.2, wall)) * (1 - v), shrubs: 0.7 * (1 - open) * (1 - v), ferns: v };
          },
        },
      ],
      // Between the trunks behind the beds.
      behind({ s, side }, random) {
        const r = random();
        if (side === 'right' && atNep(s, 8)) return r < 0.45 ? 'grass_A' : null;
        if (shade(s) > 0.5) return r < 0.3 ? 'fern_bush' : null;
        if (bare(s) > 0.5) return r < 0.6 ? 'grass_A' : null;
        return r < 0.3 ? 'grass_A' : r < 0.45 ? 'bush_B' : r < 0.53 ? 'bush_A' : r < 0.62 ? 'lau_bong' : null;
      },
    });
    // Ferns in the joints of the stone walls and on the shady banks, weeds in the drain.
    await kit.walls({ ferns: 'fern_wall', weeds: ['weed', 'grass_B'], lush: (s) => 0.12 + 0.75 * shade(s) + 0.35 * smooth(1900, 1950, s) * (1 - smooth(2010, 2040, s)) });
  },
};
