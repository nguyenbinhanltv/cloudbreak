import type { WaterPlan } from '../../world/plans/water';

/** The river of the plain: wide, shallow and slow over pale gravel, a strip of evening sky between dry fields. */
export const water: WaterPlan = {
  kind: 'river',
  // The same line as RIVER in blender/environments/terrain/places/ngoanmuc.py, as far as anyone can make it out.
  course: [
    [-4600, 760], [-3900, 560], [-3200, 420], [-2850, 455], [-2500, 520], [-1950, 580], [-1650, 640], [-1400, 690], [-1130, 660], [-900, 680], [-640, 770], [-350, 900],
    [-100, 990], [120, 1030], [480, 1130], [900, 1330], [1440, 1700], [1920, 2200], [2210, 2800], [2480, 3500], [3000, 4350],
    [3750, 5150],
  ],
  width: 46,
  body: [0.075, 0.075, 0.05],
  clear: [0.55, 0.42, 0.5],
  bed: [0.3, 0.255, 0.18],
  walls: { rock: [0.3, 0.24, 0.16], green: [0.14, 0.13, 0.05] },
  current: 0.5,
  wind: 0.3,
};
