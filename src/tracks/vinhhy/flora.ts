import { keepClear } from '../../world/landmarks/clear';
import type { FloraPlan, RoadPoint, Site } from '../../world/plans/flora';
import { pick } from '../../world/shaders/foliagePlants';
import { dryscrub } from '../../world/shaders/foliageSets/dryscrub';
import { rainforest } from '../../world/shaders/foliageSets/rainforest';
import { BACK, FRONT } from './floraBeds';
import { agaves, beaches, cactus, dragonTrees, gardens, keptFree, shorn, toGully, windTrees } from './floraPlaces';
import { landmarks } from './landmarks';

const plants = [...dryscrub, ...pick(rainforest, 'palm_dua', 'muong', 'bush_B', 'grass_B', 'weed')];
export type Plant = (typeof plants)[number]['name'];

/** The bay opens: nothing taller than a metre on the left within 60 m of the road, and only straw right behind the blocks. */
const overBay = (p: Site): boolean => p.d < 0 && p.s > 2920 && p.s < 3530 && p.dist < 60;
/** Between the road and the sand of the white cove: a shrub here would hide the water from the whole bend. */
const overSand = (p: Site): boolean => p.d < 0 && p.s > 1490 && p.s < 1890 && p.dist < 70;
/** The swept ground between the houses, where only the gardens grow. */
const inVillage = (p: Site): boolean => p.s > 4205 && p.d > 0 && p.d < 178 && p.y < 14;

/**
 * Dry tropical scrub in May: thorn bushes in clumps of three to five with bare grit and straw between them, one in four without a
 * leaf, prickly pear wherever there is rock, and nothing taller than a house except the palms of the beaches and the village.
 * Reference: docs/WORLD_VINHHY.md, section Plants. The view windows are those of the track.
 */
export const flora: FloraPlan<Plant> = {
  plants,
  sights: [
    // The shrine on its knoll, straight over the road round the head of the bay.
    { from: 3560, to: 3900, x: -79, y: 29, z: 2862, radius: 5 },
    // The stacked crest of the massif, from the grid and from the way down to the cove.
    { from: -140, to: 60, x: 440, y: 108, z: 1772, radius: 14 }, { from: 1130, to: 1440, x: 440, y: 108, z: 1772, radius: 14 },
    // The island in the mouth of the cove.
    { from: 1690, to: 1800, x: 2650, y: 60, z: 640, radius: 60 },
  ],
  keepClear: (path) => [...keepClear(landmarks, path), ...keptFree(path)],
  // The palms of the village belong to the first look over the bay, twelve hundred metres away.
  farther: 1.3,
  // Dusty olive, some shrubs darker and better fed, some that have begun to dry.
  hues: [
    { share: 0.3, colour: [1, 1, 0.95] }, { share: 0.22, colour: [0.8, 0.86, 0.84] }, { share: 0.2, colour: [1.16, 1.08, 0.86] }, { share: 0.14, colour: [0.9, 0.98, 0.8] },
    { share: 0.1, colour: [1.34, 1.14, 0.8] }, { share: 0.02, colour: [1.6, 1.1, 0.66], rare: true }, { share: 1, colour: [1, 1, 1] },
  ],
  // The few plants of the wet country are thirsty here.
  tints: { cactus_pad: [0.9, 0.8, 0.84], cactus_low: [0.9, 0.8, 0.84], tree_bang: [0.9, 0.84, 0.72], palm_dua: [0.98, 0.93, 0.74], muong: [0.84, 0.8, 0.66], bush_B: [1.2, 1.02, 0.62], grass_B: [1.45, 1.14, 0.55], weed: [1.3, 1.08, 0.62] },

  async compose(kit) {
    const { noise, smooth } = kit;
    beaches(kit);
    gardens(kit);
    windTrees(kit);
    dragonTrees(kit);
    cactus(kit);
    agaves(kit);
    await shorn(kit);

    /** Share of the ground that carries leaves: a third at the sea, everything above 250 m. */
    const share = (y: number): number => 0.32 + 0.24 * smooth(0, 60, y) + 0.22 * smooth(60, 150, y) + 0.22 * smooth(150, 260, y);
    /** Rocky backs belong to the prickly pear, hollows to the thorn. */
    const pears = (p: Site): number => smooth(0.5, 0.7, noise(p.x * 0.024 + 40, p.z * 0.024 + 9)) + 0.5 * p.rock + (p.s > 1880 && p.s < 2520 ? 0.35 : 0);
    const leafless = (p: Site): boolean => noise(p.x * 0.3 + 3, p.z * 0.3 + 71) > 0.62;

    // The hillsides: every place of the grid is a clump of thorn shrubs or a small tree, up to where the picture of the ground takes over.
    await kit.slopes({
      cover: (p) => (inVillage(p) || overBay(p) || overSand(p) ? 0 : (0.5 + 0.5 * share(p.y)) * (1 - 0.9 * smooth(520, 860, p.dist)) * (p.d < 0 && p.y < 60 ? 0.45 : 1)),
      species(p, random) {
        const gully = 1 - smooth(16, 46, toGully(p.x, p.z));
        const foot = p.s > 4000 && p.d > 0 ? 0.05 : 0;
        const r = p.pick;
        const size = p.grow * (0.72 + 0.62 * p.vary);
        if (r < 0.035 + foot + 0.16 * gully) return { kind: random() < 0.4 ? 'tree_coc_bare' : 'tree_coc', size: p.grow * (0.78 + 0.3 * p.vary), sink: 0.02, sky: 1 };
        if (r > 0.985 && p.dist < 420) return { kind: 'cactus_tall', size: 0.75 + 0.4 * p.vary };
        if (r > 0.975 && p.y > 45 && p.up > 0.85) return { kind: 'tree_wind', size: 0.8 + 0.3 * p.vary, sink: 0.02, sky: 1 };
        if (r > 0.93 && p.dist < 300 && pears(p) > 0.4) return { kind: 'cactus_pad', size: 1 + 0.3 * p.vary };
        return { kind: leafless(p) && r < 0.6 ? 'scrub_bare' : 'scrub_thorn', size: size * (leafless(p) && r < 0.6 ? 1.15 : 1) };
      },
      under: (_, free) => (free > 1.3 ? 'scrub_thorn' : free > 0.5 ? 'scrub_low' : null),
      spacing: 0.92,
    });

    await kit.scrub({
      cover: (p) => (inVillage(p) || (overBay(p) && p.dist < 36) ? 0 : overSand(p) ? 0.35 : 1),
      // Clumps some metres wide, open grit and straw between them, closing up with the height.
      closed: (p) => smooth(0.62 - 0.26 * share(p.y), 0.78 - 0.26 * share(p.y), noise(p.x * 0.12 + 5, p.z * 0.12 + 19) * 0.7 + noise(p.x * 0.031 + 61, p.z * 0.031 + 7) * 0.3) * (p.d < 0 && p.y < 60 ? 0.55 : 1),
      spacing: 1.02,
      shrub(p, far) {
        const r = p.pick;
        if (overBay(p) || overSand(p)) return r < (overBay(p) ? 0.7 : 0.25) ? 'scrub_low' : 'grass_straw';
        const pear = pears(p);
        if (far) return r < 0.2 * pear ? 'cactus_pad' : r > 0.76 ? 'scrub_bare' : r > 0.5 ? 'scrub_low' : 'scrub_thorn';
        if (r < 0.24 * pear) return 'cactus_pad';
        if (r < 0.36 * pear) return 'cactus_low';
        // Tall in the heart of a clump, cushions round it. On the sea slope the wind keeps everything down.
        if (p.inside > 0.55 && !(p.d < 0 && p.y < 60)) return leafless(p) ? 'scrub_bare' : 'scrub_thorn';
        return r > 0.85 ? 'scrub_bare' : 'scrub_low';
      },
      mat: (p) => (p.pick < 0.75 && !overSand(p) ? 'scrub_low' : 'grass_straw'),
      tuft(p, free) {
        const r = p.pick;
        if (r < 0.52) return { kind: 'grass_straw', size: 0.7 + 0.7 * p.vary };
        if (r < 0.7) return { kind: 'grass_mat', size: 0.8 + 0.7 * p.vary };
        if (overSand(p) || overBay(p)) return null;
        if (r < 0.84 && free > 0.7) return { kind: 'scrub_low', size: 0.7 + 0.5 * p.vary };
        return r < 0.84 + 0.06 * pears(p) && free > 0.8 ? { kind: 'cactus_low', size: 0.7 + 0.4 * p.vary } : null;
      },
    });

    /** Beside the brook and between the first houses. */
    const wet = (s: number): number => smooth(4138, 4150, s) * (1 - smooth(4186, 4200, s));
    const swept = ({ s, side }: RoadPoint): boolean => (side === 'right' && s > 4215) || (side === 'left' && s > 4290);
    await kit.verges({
      lanes: [
        {
          beds: FRONT,
          length: [3, 9],
          weights(at): Record<string, number> {
            const { s, side, open } = at;
            if (swept(at)) return { grit: 1, green: 0.12 };
            const climb = smooth(1870, 1900, s) * (1 - smooth(2230, 2520, s));
            if (side === 'left' && ((s > 2920 && s < 3530) || (s > 1500 && s < 1885))) return { grit: 1, straw: 0.3 };
            return { straw: 1, grit: 0.55, cushions: 0.6 - 0.2 * open, green: 2.2 * wet(s), cactus: 0.3 + 1.1 * climb + (side === 'right' ? 0.12 : 0) };
          },
        },
        {
          beds: BACK,
          length: [4, 12],
          weights(at): Record<string, number> {
            const { s, side, open } = at;
            if (swept(at)) return { none: 1 };
            const climb = smooth(1870, 1900, s) * (1 - smooth(2230, 2520, s));
            if (side === 'left' && ((s > 2920 && s < 3530) || (s > 1500 && s < 1885))) return { none: 1 };
            const wood = wet(s);
            return { straw: 0.9, thorn: (1 - 0.35 * open) * (1 - wood) * (1 - 0.85 * climb), bare: 0.45 * (1 - wood) * (1 - 0.8 * climb), cactus: 0.3 + 1.6 * climb, green: 3 * wood };
          },
        },
      ],
      behind({ s, side }, random) {
        const r = random();
        if (s > 4215 || (side === 'left' && ((s > 1500 && s < 1885) || (s > 2920 && s < 3530)))) return r < 0.12 ? 'grass_mat' : null;
        return r < 0.42 ? 'grass_straw' : r < 0.6 ? 'scrub_low' : r < 0.68 ? 'grass_mat' : null;
      },
    });
    // Tufts of straw in the joints of the rock and the masonry, and in the dust of the dry drain.
    await kit.walls({ ferns: 'grass_mat', weeds: ['grass_mat', 'grass_straw'] });
  },
};
