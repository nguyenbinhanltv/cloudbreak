import type { Stretch } from '../../world/plans/flora';

/** Where the bamboo closes over the road, and from where the rows are three and four deep. */
export const VAULT = { from: 1008, third: 1115, to: 1322 };

/** Openings on the side of the sun: shafts of light cross the road. */
export const SUN_GAPS: readonly Stretch[] = ([[1062, 1070], [1140, 1150], [1206, 1214], [1268, 1278]] as const).map(([from, to]) => ({ side: 'left', from, to }));
