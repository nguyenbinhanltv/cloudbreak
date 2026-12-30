import { plantSet } from '../foliagePlants';

/** Open highland forest of Pinus kesiya over dry grass, bracken and fallen needles. Models and atlases: blender/environments/flora/build.sh pine. */
const { tree, low } = plantSet('pine');

/** Needles let less light through than broad leaves. */
const glow = 0.2;

export const pine = [
  tree('pine_old', 'pine', 28.8, 4.8, 15.8, { glow }),
  tree('pine_tall', 'pine', 25.4, 3.7, 14, { glow }),
  tree('pine_mid', 'pine', 18.9, 3.9, 10.5, { glow }),
  tree('pine_young', 'pine', 5.4, 1.6, 3.2, { glow }),
  /** A leaning silver pole. */
  tree('pine_dead', 'pine', 14.3, 3.6, 8.2, { glow }),
  low('bracken', 'floor', 'clump', 1, 1, [9, 26, 62]),
  low('bracken_low', 'floor', 'clump', 0.7, 0.8, [7, 20, 45]),
  /** Dry grass and heath go on as pictures: in an open wood the floor is seen from far away. */
  low('straw_tall', 'floor', 'reed', 1.1, 1.1, [9, 28, 62], { picture: true, filler: true, glow: 0.35 }),
  low('straw', 'floor', 'turf', 0.65, 0.6, [7, 20, 50]),
  low('tussock', 'floor', 'turf', 0.32, 0.5, [6, 17, 40]),
  /** Fallen needles, flat on the ground. */
  low('needles', 'floor', 'creeper', 0.2, 1.5, [8, 22, 48]),
  low('heath', 'floor', 'clump', 1.4, 1.1, [9, 26, 62], { picture: true, filler: true }),
];
