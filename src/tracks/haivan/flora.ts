import type { FloraPlan, Site } from '../../world/plans/flora';
import { rainforest } from '../../world/shaders/foliageSets/rainforest';
import { BACK, FRONT } from './floraBeds';
import { casuarinas, KEEP_CLEAR, sandbar, SUN_GAPS } from './floraPlaces';

export type Plant = (typeof rainforest)[number]['name'];

/** Rainforest up to the cloud, wind-cut scrub on the saddle and the seaward side. Reference: docs/WORLD_HAIVAN.md. */
export const flora: FloraPlan<Plant> = {
  plants: rainforest,
  // Reference: docs/WORLD_HAIVAN.md, view windows.
  views: [
    { side: 'right', from: 688, to: 748, drop: 5 },
    { side: 'right', from: 800, to: 860, drop: 5 },
    { side: 'right', from: 1010, to: 1170, drop: 4, open: 0.5 },
    { side: 'right', from: 1310, to: 1465, drop: 6 },
    { side: 'left', from: 1480, to: 1705, drop: 6 },
    { side: 'right', from: 1900, to: 2110, drop: 7.5 },
    { side: 'right', from: 2160, to: 2400, drop: 8 },
    { side: 'right', from: 2700, to: 3160, drop: 7 },
    { side: 'right', from: 3160, to: 3940, drop: 7 },
    { side: 'left', from: 3420, to: 3940, drop: 1.5 },
  ],
  sights: [
    // The fort.
    { from: 1690, to: 1900, x: -236.5, y: 242, z: -1384, radius: 15 },
    // The arches of the railway viaduct.
    { from: 2150, to: 2420, x: 30, y: 124, z: -2077, radius: 13 },
    { from: 2150, to: 2420, x: -26, y: 118, z: -2106, radius: 13 },
    { from: 2150, to: 2430, x: -75, y: 114, z: -2140, radius: 13 },
    { from: 2150, to: 2430, x: -130, y: 118, z: -2184, radius: 13 },
    { from: 2150, to: 2430, x: -178, y: 126, z: -2224, radius: 13 },
  ],
  sunGaps: SUN_GAPS,
  keepClear: KEEP_CLEAR,
  // The hillside changes hue from crown to crown.
  hues: [
    { share: 0.3, colour: [1, 1, 0.92] }, { share: 0.17, colour: [0.84, 0.95, 1] }, { share: 0.16, colour: [1.08, 0.98, 0.82] }, { share: 0.13, colour: [1.15, 1.08, 0.8] },
    { share: 0.17, colour: [0.74, 0.8, 0.82] }, { share: 0.045, colour: [1.32, 1.26, 1.05] },
    { share: 0.008, colour: [1.42, 0.98, 0.68], rare: true }, { share: 0.011, colour: [1.42, 1.24, 0.66], rare: true }, { share: 1, colour: [1, 1, 0.95] },
  ],

  async compose(kit) {
    const { path, smooth, noise } = kit;
    /** The saddle under the clouds, the wind on the seaward side, and the bare slopes above the sea. */
    const cloud = (s: number, a: number, b: number, c: number, d: number): number => smooth(a, b, s) * (1 - smooth(c, d, s));
    const wind = (s: number): number => 1 - 0.8 * smooth(2640, 2740, s);
    const lush = kit.profile((s) => kit.hollow(s) * (1 - 0.65 * smooth(1700, 1790, s) * (1 - smooth(2010, 2120, s))) * wind(s));
    const spur = kit.profile((s) => Math.max(kit.spur(s), 1 - wind(s)));

    // The rows of trees right beside the road: a closed tunnel in the first forest, single accents further up.
    await kit.walk(7001, (from, side, random) => {
      const { canopy, open } = kit.at(from, side);
      const wanted = Math.max(canopy, lush(from) * 0.75) * (1 - open);
      const forest = from < 486;
      const step = forest ? 5.2 + random() * 3.2 : 6 + random() * 7 + 22 * (1 - wanted) ** 2;
      const s = from + step;
      if (open > 0.5 || SUN_GAPS.some((g) => g.side === side && s > g.from && s < g.to)) return step;
      if (!forest && random() > 0.25 + wanted) return step;
      const start = kit.start(s, side);
      const r = random();
      const name: Plant = forest ? (r < 0.58 ? 'tree_de' : r < 0.78 ? 'tree_rang' : r < 0.95 ? 'tree_cho' : 'tree_deo')
        : path.zoneAt(s).id === 'dinh-may' || s > 2660 ? (r < 0.55 ? 'tree_non2' : r < 0.8 ? 'tree_soi' : 'tree_deo')
          : r < 0.34 ? 'tree_de' : r < 0.55 ? 'tree_rang' : r < 0.7 ? 'tree_soi' : r < 0.85 ? 'tree_deo' : 'tree_cho';
      const tall = forest ? 1.02 + random() * 0.28 : 0.74 + random() * 0.34;
      if (!kit.tree(name, s, side, start + 0.5 + random() * 1.7, tall, random, { lean: forest ? 0.05 + random() * 0.08 : random() * 0.05, gap: forest ? 3.2 : 4 })) {
        kit.tree('tree_non', s, side, start + 1.2 + random() * 1.6, 0.8 + random() * 0.3, random);
      }
      // Slender stems fill the row behind.
      if (random() < 0.45 + 0.5 * wanted) {
        const q = random();
        kit.tree(q < 0.35 ? 'tree_non' : q < 0.62 ? 'tree_non2' : q < 0.82 ? 'tree_cho' : 'tree_rang', s + 2 + random() * 3, side, start + 3.4 + random() * 3.4, 0.8 + random() * 0.4, random, { gap: 2.4 });
      }
      return step;
    });

    casuarinas(kit);

    // What the masks of a place make of it, for the woods.
    const patch = (p: Site): number => noise(p.x * 0.021 + 13, p.z * 0.021 + 7);
    const lushAt = (p: Site): number => lush(p.s) * (1 - smooth(60, 200, p.dist));
    const spurAt = (p: Site): number => spur(p.s) * (1 - smooth(50, 150, p.dist));
    await kit.slopes({
      // Spurs carry fewer trees between their grass; ravines are full.
      cover: (p) => 0.97 - 0.42 * spurAt(p) * (patch(p) > 0.42 ? 1 : 0.4) + 0.1 * lushAt(p),
      species(p, random) {
        const r = p.pick;
        const windy = cloud(p.s, 1690, 1780, 1985, 2070) * (1 - smooth(90, 320, p.dist));
        const exposed = Math.max(windy, 0.7 * smooth(2660, 2760, p.s) * (1 - smooth(60, 260, p.dist)));
        const size = p.grow * (0.8 + p.vary * 0.44) * (1 - 0.32 * exposed) * (1 + 0.14 * lushAt(p));
        const stand = { radius: 3.4 * size, leanX: exposed * -0.07, leanZ: exposed * 0.05, sky: 1 - 0.62 * p.forest * (1 - spurAt(p) * 0.5) };
        const vines = noise(p.x * 0.013 + 71, p.z * 0.017 + 31) + p.flow * 0.22;
        if (vines > 0.66 + 0.12 * r && p.dist <= 170) return { ...stand, kind: r < 0.5 ? 'vine_domeB' : r < 0.86 ? 'vine_domeA' : 'vine_tower', size: size * 1.25 };
        const mix = patch(p);
        let kind: Plant;
        if (r < 0.022 + 0.02 * (1 - exposed)) kind = 'tree_troi';
        else if (exposed > 0.45) kind = r < 0.4 ? 'tree_deo' : r < 0.62 ? 'tree_soi' : r < 0.8 ? 'tree_non2' : 'tree_de';
        else if (mix > 0.62) kind = r < 0.5 ? 'tree_rang' : r < 0.72 ? 'tree_cho' : r < 0.88 ? 'tree_deo' : 'tree_soi';
        else if (mix < 0.36) kind = r < 0.5 ? 'tree_deo' : r < 0.78 ? 'tree_de' : r < 0.9 ? 'tree_non' : 'tree_cho';
        else kind = r < 0.28 ? 'tree_cho' : r < 0.52 ? 'tree_de' : r < 0.68 ? 'tree_rang' : r < 0.84 ? 'tree_deo' : r < 0.93 ? 'tree_soi' : 'tree_non2';
        // A few giants stand above the closed roof.
        const giant = kind === 'tree_troi' || (kind === 'tree_cho' && r < 0.09);
        return { ...stand, kind, size, sink: giant ? 0.1 : 0.17 + 0.25 * random() };
      },
      // Below 4.4 m shrubs take over: they grow in thickets, on this grid they would stand in rows.
      under: (p, free) => (free < 4.4 ? null : free > 9.5 ? 'tree_deo' : free > 6.4 ? 'tree_soi' : p.pick < 0.5 ? 'tree_non2' : 'vine_domeB'),
    });

    // Low growth where no trees stand: below the open views, on the spurs and on the hill of the fort.
    await kit.scrub({
      shrub(p, far) {
        const r = p.pick;
        const mix = noise(p.x * 0.05 + 5, p.z * 0.05 + 19) + p.flow * 0.2;
        if (far) return mix > 0.5 ? (r < 0.65 ? 'vine_domeA' : 'vine_domeB') : mix < 0.3 ? 'reed_A' : r < 0.75 ? 'bush_A' : 'vine_domeA';
        if (mix > 0.6) return r < 0.72 ? 'vine_domeA' : 'vine_domeB';
        if (mix > 0.4) return r < 0.5 ? 'bush_A' : r < 0.8 ? 'bush_B' : 'fern_bush';
        if (mix > 0.2) return r < 0.62 ? 'reed_A' : r < 0.85 ? 'reed_B' : 'bush_A';
        return r < 0.4 ? 'bush_B' : r < 0.7 ? 'grass_A' : 'muong';
      },
      mat: (p) => (p.pick < 0.8 ? 'vine_domeA' : 'bush_A'),
      tuft(p, free) {
        const r = p.pick;
        // Where a little more fits, reeds and low shrubs break up the grass.
        const taller = free > 0.9 ? 0.45 : 0;
        if (r < taller) {
          const kind = r < taller * 0.5 ? 'reed_B' : 'bush_B';
          return { kind, size: Math.min(free / kit.top(kind), 0.5 + 0.45 * p.vary) };
        }
        return { kind: r < 0.8 ? 'grass_A' : r < 0.92 ? 'grass_B' : 'muong', size: 0.8 + 0.8 * p.vary };
      },
    });

    const bald = (s: number): number => smooth(2660, 2760, s);
    const mist = (s: number): number => cloud(s, 1700, 1760, 2050, 2150);
    await kit.verges({
      lanes: [
        {
          beds: FRONT,
          length: [4, 13],
          weights({ s, open, canopy, wall }) {
            const l = lush(s);
            const p = spur(s);
            const b = bald(s);
            const c = mist(s);
            return {
              grass: 0.35 + p * 0.9 + open * 0.8 + b, reeds: 0.25 + p * 1.1 + b * 1.6 - canopy * 0.2, ferns: 0.7 + l * 0.8 + canopy * 0.7 - b * 0.5,
              ray: 0.15 + l * 1.3 + canopy * 0.35 - b, rieng: 0.15 + l * 0.8 + canopy * 0.35 - b, bush: 0.5 + canopy * 0.3 + c * 0.4,
              mua: 0.35 + p * 0.5 + c * 0.8 + b * 0.5 + open * 0.4, creeper: 0.35 + open * 0.7 + b * 0.4, vines: (wall > 0.4 ? 0.75 : 0.4) + l * 0.5 - b * 0.2,
              banana: 0.05 + l * 0.9 + canopy * 0.1 - b,
            };
          },
        },
        {
          beds: BACK,
          length: [6, 17],
          weights({ s, open, canopy }) {
            const l = lush(s);
            const b = bald(s);
            const c = mist(s);
            return {
              domes: 1 + l * 0.4 - b * 0.4, bananas: 0.08 + l * 1.9 + canopy * 0.15 - b - c, treeferns: 0.25 + l * 1.1 + canopy * 0.4 - b,
              shrubs: 0.7 + c * 0.4, reedbed: 0.15 + spur(s) * 1.2 + b * 1.5 - canopy * 0.3, scrub: 0.15 + open * 1.4 + c * 0.6 + b * 0.8, young: 0.45 + canopy * 0.5 - open - b,
            };
          },
        },
      ],
      // The slope still shows between the trunks.
      behind({ s }, random) {
        const r = random();
        return r < 0.2 ? 'fern_bush' : r < 0.36 ? 'bush_A' : r < 0.52 ? 'vine_domeA' : r < 0.6 ? 'vine_domeB' : r < 0.64 ? 'vine_tower'
          : r < 0.64 + 0.2 * lush(s) ? (random() < 0.5 ? 'banana_A' : 'fern_tree') : r < 0.92 ? 'ray' : 'tree_non2';
      },
    });

    await kit.walls({ curtains: ['vine_curtainA', 'vine_curtainB'], ferns: 'fern_wall', spill: 'vine_spill', weeds: ['weed', 'grass_B'], lush });
    sandbar(kit);
  },
};
