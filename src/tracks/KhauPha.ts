import type { TrackDefinition } from './types';

/**
 * KHAU PHẠ — Golden Harvest.
 * A fictional closed circuit inspired by the pass between Tú Lệ and Mù Cang Chải, driven clockwise round one big bowl of
 * rice terraces: up a side valley with the hill on the right, over the saddle, down along the wall of the bowl with the
 * mountain on the left, round a terraced knoll, over the stream and flat out along the valley floor.
 * The sun stands low in the west. It lights the bowl from behind the driver, and the last straight from the right.
 */
export const KhauPha: TrackDefinition = {
  id: 'khaupha',
  name: 'KHAU PHẠ',
  subtitle: { en: 'Golden Harvest', vi: 'Mùa vàng' },
  region: 'Tú Lệ → Mù Cang Chải',
  description: {
    en: 'September sun on rice terraces ready for harvest. S-curves flow into each other like the edges of the fields, then it is flat out through a valley of gold.',
    vi: 'Nắng chiều tháng Chín trên ruộng bậc thang vàng óng, chờ ngày gặt. Những khúc cua chữ S nối nhau mềm như bờ ruộng, rồi mở hết ga giữa cánh đồng vàng.',
  },
  difficulty: 2,
  length: 3800,
  leadIn: 140,
  runOff: 340,
  startHeadingDeg: -8,
  startElevation: 38,
  bends: [
    // -140–430 — Hương Nếp: long opening straight between village and sticky rice, one fast right round the foot of the hill.
    { from: 230, to: 420, dir: 'R', radius: 250, ease: 60 },
    // 430–1000 — Lượn Bờ Ruộng: four linked bends that cross the stream twice.
    { from: 436, to: 616, dir: 'L', radius: 102, ease: 42 },
    { from: 634, to: 792, dir: 'R', radius: 88, ease: 38 },
    { from: 804, to: 966, dir: 'L', radius: 82, ease: 36 },
    // 1000–1320 — Vòm Tre: out of the last bend and flat out through the bamboo up to the saddle.
    { from: 984, to: 1124, dir: 'R', radius: 112, ease: 42 },
    // 1320–1690 — Sừng Trời: over the crest and round one long right-hander above the whole bowl.
    { from: 1270, to: 1670, dir: 'R', radius: 235, ease: 70 },
    // 1690–2350 — Thang Vàng: along the wall of the bowl, out round the spurs and into the gullies.
    { from: 1700, to: 1866, dir: 'L', radius: 185, ease: 50 },
    { from: 1884, to: 2070, dir: 'R', radius: 98, ease: 42 },
    { from: 2086, to: 2240, dir: 'L', radius: 112, ease: 44 },
    // 2350–2700 — Mâm Xôi: heavy braking, then one long drift that tightens round the terraced knoll.
    { from: 2392, to: 2602, dir: 'R', radius: 80, radiusEnd: 60, ease: 38 },
    // 2700–3050 — Bản Lìm: over the stream, left round the foot of the village and out into the valley.
    { from: 2716, to: 2872, dir: 'L', radius: 96, ease: 40 },
    { from: 2890, to: 3050, dir: 'R', radius: 170, ease: 48 },
    // 3050–3800 — Biển Lúa: flat out; the road only leans a little to the left with the edge of the fields.
    { from: 3300, to: 3560, dir: 'L', radius: 800, ease: 70 },
  ],
  grade: [
    [-140, 0.004],
    [80, 0.012],
    [260, 0.036],
    [480, 0.046],
    [900, 0.05],
    [1150, 0.05],
    [1270, 0.042],
    [1430, -0.032],
    [1560, -0.047],
    [1900, -0.05],
    [2380, -0.05],
    [2640, -0.046],
    [2780, -0.026],
    [2930, -0.02],
    [3100, -0.012],
    [3800, -0.008],
    [4140, -0.003],
  ],
  width: [
    { s: -140, left: 7, right: 7 },
    { s: 350, left: 7, right: 7 },
    { s: 450, left: 6, right: 6 },
    { s: 1110, left: 6, right: 6 },
    { s: 1250, left: 6.5, right: 6.5 },
    { s: 1680, left: 6.5, right: 6.5 },
    { s: 1760, left: 6, right: 6 },
    { s: 2190, left: 6, right: 6 },
    { s: 2280, left: 7.2, right: 7.2 },
    { s: 2540, left: 6.6, right: 6.6 },
    { s: 2930, left: 6, right: 6 },
    { s: 3080, left: 7.7, right: 7.7 },
    { s: 3800, left: 7.7, right: 7.7 },
    { s: 4140, left: 7, right: 7 },
  ],
  shoulder: 1.1,
  bankSpeed: 38,
  maxBankDeg: 5,
  zones: [
    { id: 'huong-nep', name: { en: 'Sweet Rice', vi: 'Hương Nếp' }, from: -140, to: 430, canopy: 0.08, mist: 0, wetness: 0.04, uphill: 'right' },
    { id: 'bo-ruong', name: { en: 'Terrace Weave', vi: 'Lượn Bờ Ruộng' }, from: 430, to: 1000, canopy: 0.12, mist: 0, wetness: 0.06, uphill: 'both' },
    { id: 'vom-tre', name: { en: 'Bamboo Vault', vi: 'Vòm Tre' }, from: 1000, to: 1320, canopy: 0.85, mist: 0.04, wetness: 0.12, uphill: 'both' },
    { id: 'sung-troi', name: { en: 'Sky Horn', vi: 'Sừng Trời' }, from: 1320, to: 1690, canopy: 0.02, mist: 0, wetness: 0.03, uphill: 'left' },
    { id: 'thang-vang', name: { en: 'Golden Stairs', vi: 'Thang Vàng' }, from: 1690, to: 2350, canopy: 0.06, mist: 0, wetness: 0.05, uphill: 'left' },
    { id: 'mam-xoi', name: { en: 'Mâm Xôi Hill', vi: 'Đồi Mâm Xôi' }, from: 2350, to: 2700, canopy: 0.05, mist: 0, wetness: 0.04, uphill: 'right' },
    { id: 'ban-lim', name: { en: 'Lìm Village', vi: 'Bản Lìm' }, from: 2700, to: 3050, canopy: 0.14, mist: 0.03, wetness: 0.05, uphill: 'left' },
    { id: 'bien-lua', name: { en: 'Sea of Rice', vi: 'Biển Lúa' }, from: 3050, to: 4140, canopy: 0.03, mist: 0, wetness: 0.03, uphill: 'left' },
  ],
  barriers: [
    { side: 'left', from: -140, to: 430, kind: 'fence' },
    { side: 'left', from: 430, to: 604, kind: 'blocks' },
    // The bridges carry the same low stone parapet on both sides.
    { side: 'left', from: 604, to: 644, kind: 'stoneparapet' },
    { side: 'left', from: 644, to: 810, kind: 'bank' },
    { side: 'left', from: 810, to: 954, kind: 'stonewall' },
    { side: 'left', from: 954, to: 1002, kind: 'stoneparapet' },
    { side: 'left', from: 1002, to: 1110, kind: 'blocks' },
    { side: 'left', from: 1110, to: 1716, kind: 'bank' },
    { side: 'left', from: 1716, to: 1868, kind: 'rockcut' },
    { side: 'left', from: 1868, to: 1940, kind: 'bank' },
    { side: 'left', from: 1940, to: 2010, kind: 'stonewall' },
    { side: 'left', from: 2010, to: 2088, kind: 'bank' },
    { side: 'left', from: 2088, to: 2220, kind: 'rockcut' },
    { side: 'left', from: 2220, to: 2350, kind: 'bank' },
    { side: 'left', from: 2350, to: 2616, kind: 'wbeam' },
    { side: 'left', from: 2616, to: 2696, kind: 'stoneparapet' },
    { side: 'left', from: 2696, to: 2880, kind: 'stonewall' },
    { side: 'left', from: 2880, to: 4140, kind: 'fence' },
    { side: 'right', from: -140, to: 236, kind: 'bank' },
    { side: 'right', from: 236, to: 420, kind: 'stonewall' },
    { side: 'right', from: 420, to: 604, kind: 'bank' },
    { side: 'right', from: 604, to: 644, kind: 'stoneparapet' },
    { side: 'right', from: 644, to: 800, kind: 'blocks' },
    { side: 'right', from: 800, to: 954, kind: 'wbeam' },
    { side: 'right', from: 954, to: 1002, kind: 'stoneparapet' },
    { side: 'right', from: 1002, to: 1312, kind: 'bank' },
    { side: 'right', from: 1312, to: 1700, kind: 'stoneparapet' },
    { side: 'right', from: 1700, to: 1900, kind: 'blocks' },
    { side: 'right', from: 1900, to: 2050, kind: 'wbeam' },
    { side: 'right', from: 2050, to: 2340, kind: 'blocks' },
    { side: 'right', from: 2340, to: 2606, kind: 'bank' },
    { side: 'right', from: 2606, to: 2696, kind: 'stoneparapet' },
    { side: 'right', from: 2696, to: 2900, kind: 'wbeam' },
    { side: 'right', from: 2900, to: 4140, kind: 'fence' },
  ],
  ramps: [],
  checkpoints: [430, 1000, 1690, 2350, 3050],
  props: [],
  views: [
    // Sticky rice down to the stream, with the sun over the far hills. Groups of bamboo may stand in it.
    { side: 'left', from: -140, to: 590, drop: 1, open: 0.8 },
    // The sunlit side of the stream valley.
    { side: 'right', from: 650, to: 840, drop: 1, open: 0.85 },
    // The bowl: it opens behind the saddle, and nothing at all stands in it.
    { side: 'right', from: 1375, to: 1480, drop: 2.5 },
    { side: 'right', from: 1480, to: 1890, drop: 5 },
    { side: 'right', from: 1890, to: 2335, drop: 5, open: 0.85 },
    // Over the ravine to the sunlit east wall while the car slides round the knoll.
    { side: 'left', from: 2485, to: 2615, drop: 1, open: 0.8 },
    { side: 'right', from: 2700, to: 2890, drop: 1, open: 0.85 },
    // Fields on both sides, seen from their own level.
    { side: 'left', from: 3060, to: 4140, drop: 0.2, open: 0.9 },
    { side: 'right', from: 2900, to: 4140, drop: 0.4, open: 0.9 },
  ],
  // Over suối Tây twice, and over suối Lìm behind the knoll.
  bridges: [{ from: 604, to: 644 }, { from: 954, to: 1002 }, { from: 2616, to: 2696 }],
  tips: [
    {
      en: 'The bends of Terrace Weave are linked. Give up a little speed in the first one and the rest will flow.',
      vi: 'Các khúc cua ở Lượn Bờ Ruộng nối liền nhau. Chậm lại một chút ở cua đầu, những cua sau sẽ trôi rất mượt.',
    },
    {
      en: 'The right-hander at Mâm Xôi Hill goes on and on, and it tightens. Start the drift late and hold it to the bridge.',
      vi: 'Cua phải quanh Đồi Mâm Xôi rất dài và siết dần. Vào drift muộn một chút rồi giữ đến tận đầu cầu.',
    },
    {
      en: 'Save your boost for Sea of Rice: 750 meters flat out to the finish line.',
      vi: 'Để dành đà cho Biển Lúa: 750 mét hết ga tới vạch đích.',
    },
  ],
  intro: [
    {
      // Out over the bowl towards the terraced knoll, with the sunlit east wall behind it.
      duration: 3.6,
      fov: 46,
      eye: [[230, 172, -1120], [560, 112, -1330]],
      target: [[880, 62, -1480], [962, 50, -1470]],
    },
    {
      // Low over the rice beside the stream and up to the grid, with the sun in the back.
      duration: 2.7,
      fov: 50,
      eye: [[-118, 57, -150], [-17, 43.6, -56]],
      target: [[6, 42, -24], [1, 39.2, 4]],
    },
  ],
  driftTarget: 2200,
  weather: 'golden-hour',
  available: true,
  medals: { gold: 78, silver: 87, bronze: 99 },
};
