import type { TrackDefinition } from './types';

/**
 * HẢI VÂN — Ocean Above the Clouds.
 * A fictional closed circuit inspired by the pass between Đà Nẵng and Lăng Cô, driven south to north:
 * mountain on the left, sea on the right. Right-hand bends sit in ravines, left-hand bends run round spurs
 * and open on the sea, which is how the real road is benched into the massif.
 */
export const HaiVan: TrackDefinition = {
  id: 'haivan',
  name: 'HẢI VÂN',
  subtitle: { en: 'Ocean Above the Clouds', vi: 'Biển trên tầng mây' },
  region: 'Đà Nẵng → Lăng Cô',
  description: {
    en: 'Early morning after light rain. Climb through old rainforest to the brick gate of Hải Vân Quan, break through the clouds on the summit, then drop to the Lăng\u00a0Cô lagoon.',
    vi: 'Sớm mai sau cơn mưa nhẹ. Leo qua rừng già lên cổng gạch Hải Vân Quan, xuyên mây trên đỉnh đèo rồi đổ dốc về đầm Lập An, Lăng Cô.',
  },
  difficulty: 2,
  length: 3600,
  leadIn: 140,
  runOff: 340,
  startHeadingDeg: 6,
  startElevation: 118,
  bends: [
    // 0–480 — Rừng sớm: long opening acceleration under the canopy, one lazy left round a broad spur.
    { from: 250, to: 470, dir: 'L', radius: 420, ease: 70 },
    // 480–1120 — Cung chữ S.
    { from: 490, to: 660, dir: 'R', radius: 160, ease: 45 },
    { from: 672, to: 838, dir: 'L', radius: 122, ease: 42 },
    { from: 852, to: 1002, dir: 'R', radius: 86, ease: 36 },
    { from: 1016, to: 1150, dir: 'L', radius: 118, ease: 38 },
    // 1120–1680 — Dốc Khuỷu: the hairpin tightens from 56 m to 29 m, then the road folds back north.
    { from: 1184, to: 1292, dir: 'R', radius: 110, ease: 34 },
    { from: 1310, to: 1470, dir: 'L', radius: 56, radiusEnd: 29, ease: 26 },
    { from: 1552, to: 1720, dir: 'R', radius: 50, ease: 28 },
    // 1680–2180 — Đỉnh mây: over the ridge, then straight at the sea.
    { from: 1812, to: 1978, dir: 'R', radius: 150, ease: 55 },
    { from: 1998, to: 2176, dir: 'L', radius: 142, ease: 50 },
    // 2180–2680 — Cầu cạn: round the cove with the railway viaduct below.
    { from: 2192, to: 2352, dir: 'R', radius: 158, ease: 50 },
    { from: 2372, to: 2556, dir: 'L', radius: 146, ease: 50 },
    { from: 2570, to: 2690, dir: 'R', radius: 250, ease: 45 },
    // 3160–3600 — Lăng Cô.
    { from: 3150, to: 3392, dir: 'L', radius: 190, ease: 62 },
  ],
  grade: [
    [-140, 0.008],
    [60, 0.012],
    [260, 0.036],
    [480, 0.05],
    [760, 0.066],
    [1120, 0.074],
    [1300, 0.076],
    [1390, 0.05],
    [1470, 0.055],
    [1540, 0.084],
    [1660, 0.07],
    [1712, 0.06],
    [1912, -0.05],
    [2080, -0.072],
    [2660, -0.082],
    [3150, -0.086],
    [3300, -0.064],
    [3600, -0.045],
    [3940, -0.02],
  ],
  width: [
    { s: -140, left: 7, right: 7 },
    { s: 430, left: 7, right: 7 },
    { s: 540, left: 6.3, right: 6.3 },
    { s: 1180, left: 6.2, right: 6.2 },
    { s: 1310, left: 6.4, right: 6.6 },
    { s: 1390, left: 6.4, right: 7.4 },
    { s: 1480, left: 6.4, right: 6.8 },
    { s: 1560, left: 6, right: 6 },
    { s: 1780, left: 6, right: 6 },
    { s: 1900, left: 6.5, right: 6.5 },
    { s: 2620, left: 6.5, right: 6.5 },
    { s: 2740, left: 7, right: 9 },
    { s: 3060, left: 7, right: 9 },
    { s: 3180, left: 7, right: 7.5 },
    { s: 3600, left: 7.2, right: 7.2 },
    { s: 3940, left: 7, right: 7 },
  ],
  shoulder: 1.1,
  bankSpeed: 38,
  maxBankDeg: 5,
  zones: [
    { id: 'rung-som', name: { en: 'Dawn Forest', vi: 'Rừng Sớm' }, from: -140, to: 480, canopy: 1, mist: 0.1, wetness: 0.55, uphill: 'left' },
    { id: 'cung-chu-s', name: { en: 'Serpent Bends', vi: 'Cung Chữ S' }, from: 480, to: 1120, canopy: 0.45, mist: 0.05, wetness: 0.4, uphill: 'left' },
    { id: 'doc-khuyu', name: { en: 'Elbow Climb', vi: 'Dốc Khuỷu' }, from: 1120, to: 1680, canopy: 0.3, mist: 0.18, wetness: 0.6, uphill: 'left' },
    { id: 'dinh-may', name: { en: 'Cloud Summit', vi: 'Đỉnh Mây' }, from: 1680, to: 2180, canopy: 0.12, mist: 0.75, wetness: 0.7, uphill: 'left' },
    { id: 'cau-can', name: { en: 'Đồn Cả Viaduct', vi: 'Cầu Vòm Đồn Cả' }, from: 2180, to: 2680, canopy: 0.15, mist: 0, wetness: 0.3, uphill: 'left' },
    { id: 'doc-gio', name: { en: 'Windward Drop', vi: 'Dốc Gió' }, from: 2680, to: 3160, canopy: 0.05, mist: 0, wetness: 0.15, uphill: 'left' },
    { id: 'lang-co', name: { en: 'Lăng Cô', vi: 'Lăng Cô' }, from: 3160, to: 3940, canopy: 0.05, mist: 0, wetness: 0.12, uphill: 'left' },
  ],
  barriers: [
    { side: 'left', from: -140, to: 700, kind: 'stonewall' },
    { side: 'left', from: 700, to: 850, kind: 'rockcut' },
    { side: 'left', from: 850, to: 1320, kind: 'stonewall' },
    { side: 'left', from: 1320, to: 1470, kind: 'rockcut' },
    { side: 'left', from: 1470, to: 1700, kind: 'parapet' },
    { side: 'left', from: 1700, to: 1790, kind: 'stonewall' },
    { side: 'left', from: 1790, to: 1990, kind: 'rockcut' },
    { side: 'left', from: 1990, to: 2380, kind: 'stonewall' },
    { side: 'left', from: 2380, to: 2700, kind: 'rockcut' },
    { side: 'left', from: 2700, to: 3180, kind: 'stonewall' },
    { side: 'left', from: 3180, to: 3420, kind: 'rockcut' },
    { side: 'left', from: 3420, to: 3940, kind: 'stonewall' },
    { side: 'right', from: -140, to: 640, kind: 'parapet' },
    { side: 'right', from: 640, to: 870, kind: 'wbeam' },
    { side: 'right', from: 870, to: 1010, kind: 'parapet' },
    { side: 'right', from: 1010, to: 1180, kind: 'wbeam' },
    { side: 'right', from: 1180, to: 1480, kind: 'parapet' },
    { side: 'right', from: 1480, to: 1705, kind: 'stonewall' },
    { side: 'right', from: 1705, to: 1790, kind: 'parapet' },
    { side: 'right', from: 1790, to: 1895, kind: 'rockcut' },
    { side: 'right', from: 1895, to: 2170, kind: 'parapet' },
    { side: 'right', from: 2170, to: 2700, kind: 'wbeam' },
    { side: 'right', from: 2700, to: 3140, kind: 'parapet' },
    { side: 'right', from: 3140, to: 3420, kind: 'wbeam' },
    { side: 'right', from: 3420, to: 3940, kind: 'parapet' },
  ],
  // The right flank ends at the face of the barrier: a gap narrower than a car would be a trap.
  ramps: [{ id: 'doc-gio-ramp', from: 2796, to: 2814, dMin: 2.6, dMax: 9.2, height: 1.7, flare: 0.9 }],
  checkpoints: [480, 1120, 1680, 2180, 2680, 3160],
  props: [],
  intro: [
    {
      // Over the gate on the saddle: behind it the road leaves the clouds and turns towards the sea.
      duration: 2.8,
      fov: 45,
      eye: [[-122, 283, -1212], [-170, 265, -1274]],
      target: [[-335, 192, -1620], [-378, 188, -1750]],
    },
    {
      // The way down: the arches of the railway and the bay of Lăng Cô.
      duration: 2.2,
      fov: 44,
      eye: [[-80, 305, -1540], [-122, 289, -1604]],
      target: [[-690, 60, -2740], [-740, 55, -2790]],
    },
    {
      // Along the forest road, back down to the grid.
      duration: 1.9,
      fov: 50,
      eye: [[-14, 130, -138], [-8, 123.5, -52]],
      target: [[-8, 121, -60], [-1, 119, 0]],
    },
  ],
  tips: [
    {
      en: 'The first hairpin at Elbow Climb keeps tightening. Enter wide and get on the gas late.',
      vi: 'Cua tay áo đầu tiên ở Dốc Khuỷu siết dần về cuối. Vào rộng, đừng lên ga quá sớm.',
    },
    {
      en: 'There is a jump on the right side of Windward Drop. Land straight to earn boost.',
      vi: 'Dốc Gió có bệ nhảy bên phải. Giữ thẳng xe khi tiếp đất để được thưởng đà.',
    },
    {
      en: 'Past Cloud Summit the view opens to the sea. The road keeps turning, so watch the barrier.',
      vi: 'Qua Đỉnh Mây, biển mở ra trước mắt. Đường vẫn còn cong, coi chừng rào chắn.',
    },
  ],
  driftTarget: 1500,
  weather: 'golden-sunrise',
  available: true,
  medals: { gold: 78, silver: 86, bronze: 98 },
};
