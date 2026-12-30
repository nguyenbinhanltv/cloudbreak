import type { Ground2 } from '../../world/plans/flora';

/**
 * The stairs of Thác Bạc, both from the road upwards. They climb the cliff in turns, never steeper than 38 degrees on the
 * land of blender/environments/terrain/places/oquyho.py; builders and plants use the same lines.
 */

/** From the road to the brook of the bowl, which it crosses on a slab. */
export const NORTH: readonly Ground2[] = [[194, -953], [183, -950.5], [171, -944.5], [161, -938], [154.5, -934.5]];
export const NORTH_UP: readonly Ground2[] = [
  [150.5, -932.3], [149, -925], [136, -910], [134, -901], [132, -898], [121, -888], [114, -887], [101, -894], [104, -886], [111, -881], [114.5, -879.6], [122.6, -880.2],
];
export const SOUTH: readonly Ground2[] = [
  [189, -868.5], [188, -859], [184, -847], [179, -843], [170, -845], [158, -845], [150, -853], [146, -853.6], [144, -851], [144, -848], [146.6, -842], [137, -850], [133, -856], [134.6, -863], [133.4, -865.8],
];
