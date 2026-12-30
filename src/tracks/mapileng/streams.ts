import type { StreamsPlan } from '../../world/plans/streams';

/**
 * Khe Lạnh, the cold gully: a thread of water in the shade, the only one that runs in October. It passes under the road at s 1920, falls over the
 * wall and is gone in a sink hole behind Răng Ngựa, as streams go in limestone. The line follows the lowest ground of the baked land;
 * the heights lead it through the lip of the cut into the culvert.
 */
export const streams: StreamsPlan = {
  rock: 'limestone',
  rockTint: [0.9, 0.92, 0.94],
  streams: [
    {
      course: [
        [642, -167, 1], [654, -176, 1.2], [666, -188, 1.3], [680, -198, 1.4], [692, -206, 1.5], [698, -208, 1.5, 633.6], [706, -210, 1.5, 632.8], [712, -212, 1.5, 630], [735, -214, 1.6], [744, -210, 1.6], [752, -209, 1.6], [760, -211, 1.6], [774, -211, 1.6],
        [790, -215, 1.7], [805, -220, 1.7], [819, -226, 1.7], [835, -232, 1.8], [849, -240, 1.8], [863, -247, 1.8], [879, -244, 1.8], [895, -241, 2], [912, -241, 2], [926, -249, 2],
        [941, -256, 2], [957, -260, 2], [972, -266, 2.2], [986, -270, 2.2],
      ],
      seek: 3,
      flow: 0.4,
      fall: { mist: 0.25 },
    },
  ],
};
