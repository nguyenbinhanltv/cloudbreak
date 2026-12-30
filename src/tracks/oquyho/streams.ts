import type { StreamsPlan } from '../../world/plans/streams';

/**
 * Snow-cold water over black schist. The beds of the two falls, their brooks and pools are shaped along the same lines in
 * blender/environments/terrain/places/oquyho.py (BROOKS, THAC_BAC, THAC_TO).
 */
export const streams: StreamsPlan = {
  rock: 'schist',
  rockTint: [0.62, 0.64, 0.64],
  deep: [0.02, 0.045, 0.042],
  clear: [0.55, 0.24, 0.2],
  streams: [
    // Thác Bạc: brook on the shelf above, 45 m to the ledge under the footbridge, 33 m, a last step into the pool,
    // under the arch bridge, and on in cascades below the road. Heights are given from the pool to the outlet: the land there is
    // the bank of the road, and the water goes through it.
    {
      width: 4,
      seek: 1.5,
      flow: 1.5,
      fall: { spread: 1.9, ledges: 4, mist: 0.6 },
      course: [
        [8, -792, 1.8], [30, -812, 2], [52, -832, 2.2], [84, -851, 2.8], [96, -857, 3.4], [100, -859, 3.6], [112, -865.5, 5.5], [128, -873, 6.5], [134, -876.5, 5], [146, -884, 7.5], [151, -889, 7],
        [157, -898, 13, 282.3], [166, -909, 8, 282.3], [174, -914.5, 4.6, 282.2], [186, -920.5, 4.6, 280], [197, -926, 5, 278.4], [205, -929, 4.8, 278.1], [212, -931, 4.6], [230, -935, 4], [262, -939, 3.4], [300, -940, 3], [340, -938, 3],
      ],
    },
    // The brook of the bowl.
    {
      width: 1.5,
      seek: 2,
      flow: 0.8,
      course: [[-292, -978, 0.9], [-240, -945, 1.1], [-185, -950], [-130, -960], [-75, -980], [-20, -1000], [25, -1009], [70, -1014], [122, -986, 1.8], [146, -945, 1.9], [160, -920, 2]],
    },
    // Thác Tơ, the silk thread: 57 m, seen for one second.
    {
      width: 2.2,
      seek: 1.5,
      flow: 1,
      fall: { spread: 1.8, ledges: 3, mist: 0.9 },
      course: [
        [70, -645, 1.2], [110, -650, 1.4], [150, -654, 1.7], [170, -655, 2], [175, -655.2, 2.1], [184, -655.5, 2.8], [190, -655.8, 3], [203, -656, 4.2], [212, -656, 6], [222, -657, 3], [234, -659, 2.2],
        [246, -661, 2.2], [258, -665, 2.4], [275, -672, 2.2], [310, -690, 2.2],
      ],
    },
    // Two brooks that come down through the fog forest and pass under the road.
    {
      width: 1.6,
      seek: 3,
      flow: 0.9,
      course: [[-190, -614, 1], [-225, -628, 1.4], [-243, -650], [-256, -648, 2], [-274, -627, 1.8], [-300, -610], [-330, -590]],
    },
    {
      width: 1.6,
      seek: 3,
      flow: 0.9,
      course: [[-340, -800, 1], [-370, -805, 1.2], [-418, -822], [-434, -817], [-448, -803, 1.8], [-466, -781], [-485, -758], [-515, -729]],
    },
    // Rills under the walls at s 2628 and at s 3800.
    { width: 1.1, seek: 3, flow: 0.6, course: [[300, -1248, 0.7], [332, -1212, 0.9], [350, -1200], [368, -1188], [398, -1170], [430, -1150]] },
    { width: 1.2, seek: 3, flow: 0.7, course: [[300, -136, 0.8], [335, -141, 1], [370, -146], [395, -151], [418, -155], [446, -167], [470, -177]] },
  ],
};
