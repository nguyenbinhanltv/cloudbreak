import type { StreamDef, StreamPoint, StreamsPlan } from '../../world/plans/streams';
import { COURSES } from './courses';

/** The two brooks of the bowl, the rills that feed them, and three ditches that carry their water along the hillside. */

const brook = (name: keyof typeof COURSES, flow: number, more: Partial<StreamDef> = {}): StreamDef => ({ course: COURSES[name] as unknown as StreamPoint[], seek: 0, flow, ...more });
/** Half a metre of water between banks of earth. It lies on the ground, wherever that is. */
const ditch = (course: StreamPoint[]): StreamDef => ({ kind: 'channel', width: 0.5, flow: 0.7, course });

export const streams: StreamsPlan = {
  rock: 'granite',
  rockTint: [2.1, 1.98, 1.86],
  // Clear, a little milky from the fields: olive in the pools, sand colour where it is shallow.
  deep: [0.058, 0.068, 0.042],
  clear: [0.62, 0.45, 0.6],
  streams: [
    brook('suoi_tay', 0.9),
    brook('suoi_lim', 0.9),
    brook('khe_nho', 0.6),
    brook('khe_giua', 0.8, { fall: { mist: 0.3 } }),
    brook('khe_dau', 0.5),
    brook('khe_2', 0.6),
    brook('khe_dong_1', 0.6),
    brook('khe_dong_2', 0.6),
    brook('khe_dong_3', 0.6),
    brook('khe_dong_4', 0.5),
    // Mương Trên, from suối Tây to the village. Where the bank of the road was cut it runs in a pipe.
    ditch([[212, -700], [208, -660], [193, -623], [175, -587], [156, -557]]),
    ditch([
      [156, -495], [160, -480], [158, -440], [146, -402], [130, -366], [115, -329], [114, -289],
      [117, -249], [119, -209], [124, -169],
    ]),
    // Mương Bát, along the head of the bowl.
    ditch([[554, -1513], [576, -1503], [595, -1495], [613, -1488], [632, -1480], [651, -1474]]),
    // Mương Lìm, through the fields behind the village.
    ditch([[1106, -960], [1093, -922], [1068, -891], [1047, -858], [1047, -818], [1054, -779], [1073, -743], [1092, -708], [1110, -672], [1125, -635]]),
  ],
};
