import { plantSet } from '../foliagePlants';

/** Autumn on a limestone plateau: fields of dead maize and buckwheat, China firs, crooked trees and tufts out of cracks, straw and silver grass. Models and atlases: blender/environments/flora/build.sh karst. */
const { tree, low } = plantSet('karst');

/** Needles let less light through than broad leaves. */
const glow = 0.2;

export const karst = [
  tree('sa_moc', 'wood', 13.2, 1.8, 7.3, { glow }),
  tree('sa_moc2', 'wood', 11.5, 1.5, 6.3, { glow }),
  tree('hemlock', 'wood', 11.3, 3.9, 6.6, { glow }),
  tree('nghien', 'wood', 13.5, 5, 7.6, { glow: 0.4 }),
  /** Shades the altar and the yards. */
  tree('stone_oak', 'wood', 9.3, 5.4, 7.6, { glow: 0.45 }),
  /** The two crooked ones: `crag_tree` leaves the rock level towards +x, `crag_tree2` stands on a ledge. */
  tree('crag_tree', 'wood', 5, 2.4, 3.7, { glow: 0.4 }),
  tree('crag_tree2', 'wood', 3.8, 2, 3, { glow: 0.4 }),
  tree('plum_autumn', 'wood', 4.5, 2, 3, { glow: 0.7 }),
  low('crag_shrub', 'wood', 'clump', 1.3, 1.1, [11, 30, 64], { picture: true, glow: 0.4 }),
  /** Hangs out of a crack, facing +x. */
  low('crag_tuft', 'field', 'hanging', 0.4, 0.45, [9, 26, 62]),
  low('corn_dry', 'field', 'reed', 1.8, 0.5, [8, 24, 60], { glow: 0.5 }),
  /** Pieces of a field, 3.6 m square with rows along x. They go on as pictures: the fields are seen across the valley. */
  low('corn_bed', 'field', 'reed', 1.9, 2.1, [12, 34, 74], { picture: true, glow: 0.5 }),
  low('corn_bed2', 'field', 'reed', 1.7, 2.1, [12, 34, 74], { picture: true, glow: 0.5 }),
  low('corn_stook', 'field', 'reed', 1.8, 0.8, [10, 28, 66], { picture: true, glow: 0.35 }),
  low('buckwheat', 'field', 'turf', 0.6, 0.45, [6, 16, 40]),
  /** A closed piece of a bed, 3.5 m wide. */
  low('buckwheat_bed', 'field', 'turf', 0.55, 1.75, [11, 30, 70], { picture: true }),
  low('silver_grass', 'field', 'reed', 2.2, 0.9, [10, 28, 66], { picture: true, filler: true, glow: 0.75 }),
  low('dry_grass', 'field', 'turf', 0.5, 0.5, [7, 18, 42], { glow: 0.5 }),
  /** Two metres of tussocks; covers the slopes as far as one can see. */
  low('grass_drift', 'field', 'turf', 0.5, 1.2, [8, 26, 62], { picture: true, filler: true, glow: 0.5 }),
  low('wormwood', 'field', 'clump', 0.8, 0.45, [7, 20, 48]),
];
