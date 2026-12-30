import type { FloraPlan, Site } from '../../world/plans/flora';
import { pick } from '../../world/shaders/foliagePlants';
import { cloudforest } from '../../world/shaders/foliageSets/cloudforest';
import { rainforest } from '../../world/shaders/foliageSets/rainforest';
import { BACK, FRONT } from './floraBeds';
import { brookBeds, keepClear } from '../../world/landmarks/clear';
import { landmarks } from './landmarks';
import { streams } from './streams';
import { KEEP_CLEAR, landmarksTrees, LIGHT_GAPS, poles, rhododendron, SIGHTS, windswept } from './floraPlaces';

const shared = pick(rainforest, 'tree_de', 'tree_soi', 'tree_non', 'tree_non2', 'fern_tree', 'fern_bush', 'fern_wall', 'ray', 'bush_A', 'bush_B', 'reed_A', 'reed_B', 'grass_A', 'grass_B', 'weed', 'vine_spill');

export type Plant = (typeof cloudforest)[number]['name'] | (typeof shared)[number]['name'];

/** Mossy forest in the fog, a bare windy ridge above the clouds, oaks and bamboo in the first sun. Reference: docs/WORLD_OQUYHO.md. */
export const flora: FloraPlan<Plant> = {
  plants: [...cloudforest, ...shared],
  sights: SIGHTS,
  sunGaps: LIGHT_GAPS,
  keepClear: (path) => [...keepClear(landmarks, path), ...brookBeds(streams), ...KEEP_CLEAR],
  // Small steps between olive, blue-green and brown green; now and then a crown in young copper leaf.
  hues: [
    { share: 0.28, colour: [1, 1, 0.95] }, { share: 0.2, colour: [0.84, 0.95, 1.02] }, { share: 0.18, colour: [1.1, 1.02, 0.84] }, { share: 0.16, colour: [0.74, 0.82, 0.86] },
    { share: 0.1, colour: [1.2, 1.12, 0.86] }, { share: 0.02, colour: [1.5, 0.96, 0.7], rare: true }, { share: 1, colour: [0.94, 1, 0.92] },
  ],
  // The lowland kinds are darker and cooler up here, grass on the ridge is straw.
  tints: {
    // In the blue light of the fog fresh green and blue-green come out too bright.
    pomu: [0.92, 0.82, 0.74], tsuga: [0.94, 0.9, 0.82], truc_clump: [0.86, 0.84, 0.8], do_quyen_tree: [0.95, 0.96, 0.9],
    tree_de: [0.62, 0.7, 0.74], tree_soi: [0.66, 0.72, 0.74], tree_non: [0.7, 0.76, 0.78], tree_non2: [0.7, 0.76, 0.78],
    fern_tree: [0.8, 0.72, 0.68], fern_bush: [0.8, 0.7, 0.62], fern_wall: [0.84, 0.76, 0.68], ray: [0.76, 0.72, 0.7],
    bush_A: [0.72, 0.76, 0.76], bush_B: [0.76, 0.78, 0.76], reed_A: [1, 0.92, 0.78], reed_B: [1.18, 0.98, 0.78], grass_A: [0.92, 0.84, 0.72], grass_B: [0.84, 0.82, 0.74], vine_spill: [0.7, 0.76, 0.78],
  },

  async compose(kit) {
    const { path, smooth, noise } = kit;
    /** Zones along the road, blended: forest in the fog, open ridge, slope of the falls, sunlit walls, shore of the clouds. */
    const fog = kit.profile((s) => 1 - smooth(1366, 1400, s));
    const ridge = kit.profile((s) => smooth(1376, 1410, s) * (1 - smooth(2440, 2500, s)));
    const falls = kit.profile((s) => smooth(2480, 2560, s) * (1 - smooth(3040, 3100, s)));
    const shore = kit.profile((s) => smooth(3700, 3800, s));
    const moss = kit.profile((s) => smooth(560, 660, s) * fog(s));
    /** Mown and grazed ground between the road and the hamlet: nothing taller than a man's knee hides the houses. */
    const hamlet = kit.profile((s) => smooth(3880, 3925, s) * (1 - smooth(4125, 4160, s)));
    /** Trees shrink towards the notch: 12 m at 1300, 6 m at 1366. */
    const tall = kit.profile((s) => 1 - 0.5 * smooth(1290, 1372, s));
    const damp = kit.profile((s) => Math.max(kit.hollow(s) * (1 - ridge(s)), 0.9 * smooth(28, 6, Math.abs(s - 690)), 0.9 * smooth(28, 6, Math.abs(s - 965)), 0.7 * smooth(60, 10, Math.abs(s - 2976))));
    const taro = (s: number): number => Math.max(smooth(26, 8, Math.abs(s - 690)), smooth(26, 8, Math.abs(s - 965)));

    // Poles of the power line keep their place before anything grows.
    for (const c of poles(kit)) if (c.shape === 'disc') kit.take(c.x, c.z);
    landmarksTrees(kit);

    // Trunks right beside the road: the tunnel of the fog forest, thinner in the moss bends, single trees in the sun.
    await kit.walk(4101, (from, side, random) => {
      const forest = fog(from);
      const right = side === 'right';
      if (ridge(from) > 0.5) return 12;
      const { open, wall } = kit.at(from, side);
      const tunnel = forest * smooth(30, 80, from) * (1 - 0.35 * moss(from));
      const step = forest > 0.5 ? 6 + random() * 4.5 + 5 * (1 - tunnel) : 16 + random() * 20;
      const s = from + step;
      if (s > path.sMax - 6 || open > 0.5 || LIGHT_GAPS.some((g) => g.side === side && s > g.from && s < g.to)) return step;
      if (forest < 0.5) {
        // East side: oaks above the walls, nothing that rises over the road below it.
        if (!right || random() < 0.4 * falls(s)) return step;
        const kind: Plant = falls(s) > 0.5 ? (random() < 0.7 ? rhododendron(random) : 'tree_soi') : random() < 0.45 ? 'tree_non' : random() < 0.5 ? 'oak_moss_B' : rhododendron(random);
        kit.tree(kind, s, side, kit.start(s, side) + 1 + random() * 2.5, 0.6 + random() * 0.35, random, { lean: random() * 0.04, gap: 4 });
        return step;
      }
      const start = kit.start(s, side);
      const r = random();
      const m = moss(s);
      const kind: Plant = r < 0.36 + 0.14 * m ? 'oak_moss_A' : r < 0.5 + 0.26 * m ? 'oak_moss_B' : r < 0.76 + 0.1 * m ? 'tree_de' : 'tree_soi';
      const size = (kind === 'tree_de' ? 0.72 : kind === 'tree_soi' ? 1.12 : kind === 'oak_moss_B' ? 1.06 : 0.88) * (1 + random() * 0.26) * tall(s) * (wall > 1 ? 0.94 : 1);
      const turn = kind === 'oak_moss_B' ? (random() - 0.5) * 1.1 : random() * 6.28;
      if (!kit.tree(kind, s, side, start + 0.6 + random() * 2.2, size, random, { turn, lean: 0.03 + random() * 0.08, gap: 4.2 })) {
        kit.tree(random() < 0.5 ? 'tree_non2' : rhododendron(random), s, side, start + 1.2 + random() * 2, (0.8 + random() * 0.4) * tall(s), random, { gap: 3 });
      }
      // A second row of slender stems, so that the wood gets darker and not emptier behind the first trunks.
      if (random() < 0.5) {
        const q = random();
        kit.tree(q < 0.4 ? 'oak_moss_A' : q < 0.62 ? 'tree_de' : q < 0.85 ? 'tree_non2' : 'oak_moss_B', s + 2 + random() * 4, side, start + 5.5 + random() * 5, (0.72 + random() * 0.35) * tall(s), random, { turn: random() * 6.28, gap: 4 });
      }
      return step;
    });

    // ------------------------------------------------------------ slopes

    const patch = (p: Site): number => noise(p.x * 0.017 + 13, p.z * 0.017 + 7);
    /** 1 = the wet, dark side behind the spine. */
    const west = (p: Site): number => (p.s < 1420 ? 1 : 0);
    /** Where no tree may stand whatever the land says: the ridge, the bowl, the bare top of the mountain, the steep north side above its forest line. */
    const bare = (p: Site): boolean => {
      if (p.y > 452 - 14 * patch(p)) return true;
      if (p.s < 1400 || p.s > 2560) return false;
      // Right of the ridge road lies the bowl; only the foot of the massif behind it carries trees.
      if (p.d > 0) return p.dist < 190 || (p.x > 60 && p.z < -800) || p.y < 322;
      return p.y > 318 - 26 * patch(p) || p.dist < 26;
    };
    await kit.slopes({
      cover(p) {
        if (bare(p)) return 0;
        const near = 1 - smooth(48, 96, p.dist);
        // Trunks stand 8 m apart beside the road; further away the crowns close.
        if (west(p)) return (0.44 + 0.08 * moss(p.s)) * near + 0.97 * (1 - near);
        if (p.s < 2560) return 0.8 * (1 - smooth(300, 330, p.y));
        // East flank: a third of it, mostly the noses, stays open.
        const open = smooth(0.52, 0.66, patch(p) + 0.12 * kit.spur(p.s) - 0.25 * p.flow);
        const beside = p.d < 0 ? 0.32 : p.s < 3060 ? 0.24 : 0.38;
        return (beside * near + 0.9 * (1 - near)) * (1 - 0.92 * open);
      },
      species(p, random) {
        const r = p.pick;
        const dark = west(p);
        const near = 1 - smooth(48, 96, p.dist);
        // Low and gnarled where the wind reaches them, tall in the ravines.
        const high = dark ? smooth(395, 445, p.y) : smooth(300, 420, p.y);
        const size = p.grow * (0.82 + p.vary * 0.4) * (1 - 0.42 * high) * (1 + 0.1 * p.flow) * (p.dist < 60 ? tall(p.s) : 1);
        const stand = { radius: 3.4 * size, sky: 1 - (dark ? 0.62 : 0.45) * p.forest, sink: near > 0.5 ? 0.01 + 0.05 * random() : 0.14 + 0.2 * random() };
        const mix = patch(p);
        // Conifers stand together on the ribs.
        const spires = smooth(0.56, 0.72, noise(p.x * 0.011 + 90, p.z * 0.011 + 44)) * (1 - high);
        if (r < 0.035 + 0.13 * spires) return { ...stand, kind: random() < 0.55 ? 'pomu' : 'tsuga', size: size * (0.74 + 0.2 * random()), sink: 0.08 + 0.1 * random() };
        let kind: Plant;
        if (high > 0.55) kind = r < 0.45 ? rhododendron(random) : r < 0.75 ? 'oak_moss_B' : r < 0.9 ? 'tree_soi' : 'tree_non2';
        else if (dark) kind = r < 0.36 + 0.12 * moss(p.s) ? 'oak_moss_A' : r < 0.56 + 0.14 * moss(p.s) ? 'oak_moss_B' : r < 0.84 ? 'tree_de' : 'tree_soi';
        else if (p.s < 3100 && p.dist < 120) kind = r < 0.45 ? rhododendron(random) : r < 0.75 ? 'tree_soi' : 'oak_moss_B';
        else if (mix < 0.4) kind = r < 0.5 ? 'tree_de' : r < 0.75 ? 'oak_moss_A' : 'tree_non';
        else kind = r < 0.3 ? 'tree_soi' : r < 0.5 ? 'tree_non' : r < 0.72 ? 'oak_moss_A' : r < 0.86 ? 'tree_non2' : rhododendron(random);
        const own = kind === 'tree_de' ? 0.8 : kind === 'oak_moss_A' ? 0.94 : kind === 'tree_soi' ? 1.2 : kind === 'do_quyen_tree' || kind === 'do_quyen_red' ? 1.15 : 1.05;
        return { ...stand, kind, size: size * own };
      },
      // Beside the sunlit road the gaps stay gaps.
      under: (p, free) => (free < 2 || (p.s > 1400 && p.s < 2560) ? null : p.s > 2560 && p.dist < 75 ? (p.pick < 0.3 ? 'truc_clump' : p.pick < 0.6 ? 'bush_A' : null) : free > 6.5 ? 'tree_soi' : free > 4 ? 'tree_non2' : p.pick < 0.5 ? 'truc_clump' : 'bush_A'),
    });

    // ------------------------------------------------------------ low growth

    await windswept(kit);

    /** The ridge has its own carpet, see `windswept`. */
    const combed = (p: Site): boolean => p.s > 1384 && p.s < 2560;
    await kit.scrub({
      cover(p) {
        if (combed(p)) return p.dist < 200 ? 0 : 0.5;
        return west(p) ? 0.86 : p.d > 0 && p.dist < 58 ? 1 - 0.45 * hamlet(p.s) : 1;
      },
      closed(p) {
        const t = noise(p.x * 0.034 + 41, p.z * 0.034 + 3) * 0.6 + noise(p.x * 0.11 + 7, p.z * 0.11 + 53) * 0.4;
        // Under the trees thickets of fern and bamboo with black litter between them.
        return west(p) ? 0.95 * smooth(0.36, 0.54, t + 0.2 * p.flow) : smooth(0.38, 0.56, t + 0.25 * p.flow);
      },
      shrub(p, far) {
        const r = p.pick;
        const mix = noise(p.x * 0.045 + 5, p.z * 0.045 + 19) + p.flow * 0.2;
        if (west(p)) {
          if (far) return mix > 0.55 ? 'fern_tree' : r < 0.6 ? 'truc_clump' : 'bush_A';
          if (mix > 0.6) return r < 0.3 + 0.4 * damp(p.s) ? 'fern_tree' : 'fern_bush';
          if (mix < 0.36) return r < 0.7 ? 'truc_clump' : 'fern_bush';
          return r < 0.5 ? 'fern_bush' : r < 0.72 ? 'moss_cushion' : r < 0.86 ? 'bush_A' : rhododendron(() => p.vary);
        }
        if (p.d > 0 && p.dist < 58 && hamlet(p.s) > 0.4) return r < 0.62 ? 'truc_low' : r < 0.9 ? 'fern_bush' : 'bush_B';
        if (far) return mix > 0.56 ? 'bush_A' : mix > 0.3 ? 'truc_low' : r < 0.6 ? 'truc_clump' : 'reed_A';
        if (mix > 0.62) return r < 0.6 ? 'bush_A' : r < 0.94 ? 'bush_B' : rhododendron(() => p.vary);
        if (mix > 0.42) return r < 0.62 ? 'truc_clump' : r < 0.85 ? 'truc_low' : 'bush_B';
        return r < 0.45 ? 'truc_low' : r < 0.75 ? 'reed_B' : 'bush_B';
      },
      mat: (p) => (p.pick < 0.75 ? 'truc_low' : 'bush_A'),
      tuft: (p, free) => (west(p) ? { kind: 'moss_cushion', size: 0.9 + 1.4 * p.vary } : { kind: p.pick < 0.7 ? 'sedge' : p.pick < 0.85 || free < 0.6 ? 'truc_low' : 'reed_B', size: 0.6 + 0.7 * p.vary }),
    });

    await kit.verges({
      lanes: [
        {
          beds: FRONT,
          length: [4, 12],
          weights({ s, side, open, wall }) {
            const f = fog(s);
            const g = ridge(s);
            const d = damp(s);
            const mown = side === 'right' ? hamlet(s) : 0;
            const sunny = (1 - f) * (1 - g) * (1 - 0.7 * mown);
            return {
              ferns: f * (0.9 + d) + 0.4 * mown + sunny * (0.15 + d * 0.9 + falls(s) * 0.4), moss: f * (0.75 + 0.5 * moss(s) + (wall > 0.4 ? 0.4 : 0)) + falls(s) * 0.3, taro: 2.2 * taro(s) * f,
              bamboo: f * (side === 'left' ? 0.6 : 0.2) * (1 - 0.5 * moss(s)) + sunny * 0.35 - open * 0.6, bush: f * 0.3 + sunny * 0.4, grass: f * 0.12 + sunny * 0.35 + 1.1 * mown,
              dry: sunny * (0.9 + open * 0.7 - falls(s) * 0.5), reeds: shore(s) * (side === 'right' ? 1.3 * (1 - mown) : 0.5) + sunny * 0.12 * (1 - mown), bare: f * 0.25 + 0.001,
            };
          },
        },
        {
          beds: BACK,
          length: [6, 16],
          weights({ s, side, open }) {
            const f = fog(s);
            const g = ridge(s);
            const d = damp(s);
            const mown = side === 'right' ? hamlet(s) : 0;
            const sunny = (1 - f) * (1 - g) * (1 - 0.85 * mown);
            return {
              treeferns: f * (0.18 + 2 * d) + sunny * smooth(2780, 2840, s) * falls(s) * (0.2 + 1.6 * d), ferns: f * (1 + 0.4 * moss(s)), bamboo: f * (side === 'left' ? 0.55 : 0.25) * (1 - 0.6 * moss(s)) + sunny * (0.5 - 0.3 * open),
              shrubs: f * 0.25 + sunny * 0.6, young: f * 0.4 + sunny * (0.25 - open * 0.3), scrub: sunny * (0.5 + open * 0.7), reedbed: shore(s) * (side === 'right' ? 0.9 * (1 - mown) : 0.4), meadow: sunny * (0.4 + open * 0.8) + 1.2 * mown,
            };
          },
        },
      ],
      behind({ s, side }, random) {
        const r = random();
        if (ridge(s) > 0.3) return null;
        if (side === 'right' && hamlet(s) > 0.4) return r < 0.5 ? 'sedge' : r < 0.7 ? 'fern_bush' : null;
        if (fog(s) > 0.5) return r < 0.36 ? 'fern_bush' : r < 0.56 ? 'moss_cushion' : r < 0.62 + 0.22 * damp(s) ? 'fern_tree' : r < 0.82 ? 'truc_clump' : r < 0.9 ? 'ray' : null;
        return r < 0.3 ? 'sedge' : r < 0.45 ? 'truc_clump' : r < 0.62 ? 'bush_A' : r < 0.78 ? 'fern_bush' : 'reed_B';
      },
    });

    await kit.walls({
      curtains: ['moss_curtain', 'moss_curtain'], ferns: 'fern_wall', spill: 'vine_spill', weeds: ['weed', 'grass_B'],
      // Dripping in the fog, dry on the ridge and in the sun, wet again beside the falls.
      lush: (s) => Math.max(fog(s) * (0.75 + 0.25 * damp(s)), damp(s) * 0.8) - ridge(s) * 0.6,
    });
  },
};

