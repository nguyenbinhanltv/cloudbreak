import { brookBeds } from '../../world/landmarks/clear';
import type { FloraPlan } from '../../world/plans/flora';
import { pick } from '../../world/shaders/foliagePlants';
import { karst } from '../../world/shaders/foliageSets/karst';
import { rainforest } from '../../world/shaders/foliageSets/rainforest';
import { BACK, FRONT } from './floraBeds';
import { builtGround, copses, fields, inField, SIGHTS, silver, skyline, villages } from './floraPlaces';
import { coldRavine, cragTrees, ledges } from './floraRock';
import { streams } from './streams';

/** The few broad leaves of the damp ravine come from the coast. */
const damp = pick(rainforest, 'bush_A', 'bush_B', 'fern_bush', 'reed_B', 'grass_B', 'weed');
export type Plant = (typeof karst)[number]['name'] | (typeof damp)[number]['name'];

/**
 * Late October on the plateau: sparse, dry and tough. The rock is the picture, plants give it its size: straw on every slope that holds
 * earth, grey shrubs on the ledges, trees only where a farmer or a cleft protects them. Reference: docs/WORLD_MAPILENG.md.
 */
export const flora: FloraPlan<Plant> = {
  plants: [...karst, ...damp],
  sights: SIGHTS,
  keepClear: (path) => [...brookBeds(streams), ...builtGround(path)],
  // Evergreens after a month without rain: dusty, greyed, one in ten turning.
  hues: [
    { share: 0.3, colour: [1, 1, 1] }, { share: 0.24, colour: [0.84, 0.9, 0.94] }, { share: 0.2, colour: [1.1, 1.05, 0.9] }, { share: 0.16, colour: [0.92, 0.88, 0.84] },
    { share: 0.05, colour: [1.24, 1.08, 0.78] }, { share: 1, colour: [0.9, 0.96, 0.9] },
  ],
  tints: { bush_A: [0.98, 0.88, 1.02], bush_B: [1, 0.88, 1], grass_B: [1.12, 0.98, 0.86], weed: [1.08, 0.95, 0.9], fern_bush: [1.04, 0.92, 0.88], reed_B: [1.12, 1, 0.92], crag_tuft: [0.78, 0.82, 0.7] },

  async compose(kit) {
    const { smooth, noise } = kit;
    const between = (s: number, a: number, b: number, ramp = 14): number => smooth(a - ramp, a + ramp, s) * (1 - smooth(b - ramp, b + ramp, s));
    /** 0..1: the damp shade of Khe Lạnh; the villages; the bare crest between the gate and the nose. */
    const cold = kit.profile((s) => between(s, 1856, 2004));
    const tended = kit.profile((s) => Math.max(1 - smooth(214, 250, s), smooth(3050, 3076, s)));
    const crest = kit.profile((s) => between(s, 1340, 1668));

    // What the picture depends on first: trees people planted, then those that found a place themselves.
    villages(kit);
    copses(kit);
    skyline(kit);
    await cragTrees(kit);
    await fields(kit);
    coldRavine(kit);
    silver(kit);
    await ledges(kit);

    // Scrub in the hollows, up to the far slopes, where it is a dark grain on the straw.
    await kit.slopes({
      cover: (p) => (inField(p.s, p.d, 4) ? 0 : 0.5 * smooth(0.36, 0.6, noise(p.x * 0.017 + 5, p.z * 0.017 + 31) + 0.25 * p.flow) + 0.03),
      species(p) {
        const old = p.up > 0.8 && p.flow > 0.35 && p.pick < 0.04;
        const kind: Plant = old && p.dist > 40 ? 'nghien' : p.pick > 0.95 ? 'crag_tree2' : 'crag_shrub';
        const size = kind === 'nghien' ? 0.5 + 0.3 * p.vary : kind === 'crag_tree2' ? 0.6 + 0.5 * p.vary : (0.85 + 0.75 * p.vary) * (p.dist > 120 ? p.grow * 1.15 : 1);
        return { kind, size, sink: 0.05, sky: 1 };
      },
      under: (_, free) => (free > 0.8 ? 'crag_shrub' : null),
      spacing: 1.05,
    });
    await kit.scrub({
      cover: (p) => (inField(p.s, p.d, 1.5) ? 0 : 1 - 0.35 * tended(p.s)),
      closed(p) {
        const patch = noise(p.x * 0.05 + 23, p.z * 0.05 + 2) * 0.6 + noise(p.x * 0.14 + 7, p.z * 0.14 + 51) * 0.4;
        return 0.12 + 0.8 * smooth(0.34, 0.66, patch);
      },
      spacing: 1.06,
      shrub(p, far) {
        const mix = noise(p.x * 0.045 + 5, p.z * 0.045 + 19) + 0.3 * p.flow;
        if (far) return mix > 0.62 && p.pick < 0.5 ? 'crag_shrub' : 'grass_drift';
        if (cold(p.s) > 0.5 && p.pick < 0.4) return p.pick < 0.2 ? 'bush_B' : 'bush_A';
        return mix > 0.6 && p.pick < 0.42 ? 'crag_shrub' : p.pick > 0.93 ? 'wormwood' : 'grass_drift';
      },
      tuft: (p) => ({ kind: p.pick < 0.86 ? 'dry_grass' : 'wormwood', size: 0.7 + 0.65 * p.vary }),
    });
    await kit.verges({
      lanes: [
        {
          beds: FRONT,
          length: [4, 13],
          weights({ s, open }) {
            const damp = cold(s);
            const farm = tended(s);
            return { bare: 0.5 + 1.1 * crest(s) + 0.5 * open - damp, straw: 1.1 - 0.6 * damp, mugwort: 0.12 + 0.95 * farm - 0.5 * crest(s), thorn: 0.42 - 0.4 * farm - 0.3 * open - damp, green: 2.6 * damp };
          },
        },
        {
          beds: BACK,
          length: [6, 18],
          weights({ s, open }) {
            const damp = cold(s);
            const farm = tended(s);
            return { bare: 0.55 + 0.9 * crest(s) - damp, straw: 1.1 - 0.6 * damp, silver: 0.32 + 0.9 * between(s, 1800, 1876) + 0.9 * between(s, 2896, 3060) - 0.9 * farm - 0.3 * open, thorn: 0.6 - 0.45 * farm - 0.35 * open, green: 2.4 * damp };
          },
        },
      ],
      behind({ s }, random) {
        const r = random();
        if (cold(s) > 0.5 && r < 0.4) return r < 0.2 ? 'bush_B' : 'fern_bush';
        return r < 0.5 ? 'grass_drift' : r < 0.62 ? 'crag_shrub' : r < 0.72 ? 'dry_grass' : null;
      },
    });
    // Tufts out of every joint, dust-green in the shade; weeds in the drain.
    await kit.walls({ ferns: 'crag_tuft', weeds: ['weed', 'dry_grass'], lush: (s) => 0.6 * cold(s) });
  },
};
