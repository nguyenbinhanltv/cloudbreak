import type { TrackDefinition } from './types';

/**
 * VĨNH HY — Sapphire Coast.
 * A fictional closed circuit inspired by the coast road from Bình Tiên to Vĩnh Hy, driven north to south: sea on the
 * left, the dry granite foothills of Núi Chúa on the right. Right-hand bends run round rocky noses and open on the sea,
 * left-hand bends sit in the coves between them. The sea is hidden once, where the road cuts through the neck of a
 * headland; the last bend of that cut lets go of the whole bay at once.
 */
export const VinhHy: TrackDefinition = {
  id: 'vinhhy',
  name: 'VĨNH HY',
  subtitle: { en: 'Sapphire Coast', vi: 'Bờ biển lam ngọc' },
  region: 'Bình Tiên → Vĩnh Hy',
  description: {
    en: 'A high, hard sun over the driest coast in Vietnam. Honey-colored granite, thorn scrub and glass-clear water. The fastest road of all: flat out through a cleft in the rock, and a whole bay opens in front of you.',
    vi: 'Nắng gắt trên dải bờ biển khô hạn nhất Việt Nam. Đá màu mật ong, bụi gai và làn nước trong vắt. Cung đường nhanh nhất: lao hết ga qua khe đá, cả vịnh biển bất chợt mở ra trước mắt.',
  },
  difficulty: 3,
  length: 4500,
  leadIn: 140,
  runOff: 340,
  startHeadingDeg: -165,
  startElevation: 27,
  bends: [
    // 420–1120 — Mũi San Hô: a dry gully, then one long bend round the cape with a paved viewpoint on the outside.
    // Not banked: a raised outer edge would cover the sea, and the sea is all there is to see here.
    { from: 420, to: 665, dir: 'L', radius: 250, ease: 60 },
    { from: 675, to: 1100, dir: 'R', radius: 195, ease: 60, bank: 0 },
    // 1120–1880 — Bãi Cát Trắng: braking downhill into a drift round the beach; the car park on the inside is paved.
    { from: 1520, to: 1885, dir: 'L', radius: 118, ease: 55 },
    // 1880–2500 — Dốc Xương Rồng: uphill at full boost, then hard round the nose.
    { from: 2205, to: 2465, dir: 'R', radius: 100, ease: 45 },
    // 2500–2930 — Hẻm Đá Mật Ong: a fast S between boulder walls. The left bend keeps the bay hidden to the last metre.
    { from: 2525, to: 2695, dir: 'R', radius: 330, ease: 55 },
    { from: 2710, to: 2915, dir: 'L', radius: 300, ease: 60 },
    // 2930–3520 — Vịnh Lam Ngọc: straight at the bay, then along its shore. Nothing to do but look, so it is not banked either.
    { from: 3070, to: 3375, dir: 'R', radius: 450, ease: 70, bank: 0 },
    // 3520–3980 — Lượn Quanh Vịnh.
    { from: 3530, to: 3900, dir: 'L', radius: 265, ease: 70 },
    // 3980–4500 — Làng Chài: round the knoll of the shrine, round the mouth of the stream, along the harbour.
    { from: 3945, to: 4085, dir: 'R', radius: 135, ease: 40 },
    { from: 4100, to: 4305, dir: 'L', radius: 128, ease: 45 },
  ],
  grade: [
    [-140, -0.01],
    [60, -0.016],
    // Up to the cape before the bend begins, level round it: a road that still climbed would stand between the driver and the sea.
    [330, -0.022],
    [470, 0.0374],
    [600, 0.0574],
    [710, 0.0534],
    [800, 0.0194],
    [880, 0.0074],
    [1000, -0.012],
    [1100, -0.036],
    [1200, -0.06],
    [1420, -0.084],
    [1590, -0.006],
    [1750, 0.004],
    [1900, 0.075],
    [2180, 0.086],
    [2340, 0.056],
    [2560, 0.036],
    [2830, 0.036],
    [3010, -0.043],
    [3420, -0.063],
    [3700, -0.052],
    [4000, -0.036],
    [4300, -0.006],
    [4460, 0],
    [4840, 0],
  ],
  width: [
    { s: -140, left: 7.5, right: 7.5 },
    { s: 620, left: 7.5, right: 7.5 },
    { s: 760, left: 9, right: 7 },
    { s: 960, left: 9, right: 7 },
    { s: 1100, left: 7.2, right: 7.2 },
    { s: 1500, left: 7.4, right: 7.4 },
    { s: 1620, left: 9.6, right: 7 },
    { s: 1800, left: 9.6, right: 7 },
    { s: 1920, left: 7, right: 7 },
    { s: 2180, left: 6.8, right: 6.8 },
    { s: 2330, left: 6.8, right: 7.6 },
    { s: 2480, left: 7, right: 7 },
    { s: 2840, left: 7, right: 7 },
    { s: 3000, left: 8, right: 8 },
    { s: 3880, left: 8, right: 8 },
    { s: 3980, left: 7, right: 7 },
    { s: 4300, left: 7, right: 7 },
    { s: 4420, left: 7.5, right: 7.5 },
    { s: 4840, left: 7.5, right: 7.5 },
  ],
  shoulder: 1.1,
  bankSpeed: 50,
  maxBankDeg: 5,
  zones: [
    { id: 'mien-nang-gio', name: { en: 'Sun and Wind', vi: 'Miền Nắng Gió' }, from: -140, to: 480, canopy: 0, mist: 0, wetness: 0, uphill: 'right' },
    { id: 'mui-san-ho', name: { en: 'Coral Cape', vi: 'Mũi San Hô' }, from: 480, to: 1120, canopy: 0, mist: 0, wetness: 0, uphill: 'right' },
    { id: 'bai-cat-trang', name: { en: 'White Sand Cove', vi: 'Bãi Cát Trắng' }, from: 1120, to: 1880, canopy: 0.05, mist: 0, wetness: 0, uphill: 'right' },
    { id: 'doc-xuong-rong', name: { en: 'Cactus Climb', vi: 'Dốc Xương Rồng' }, from: 1880, to: 2500, canopy: 0, mist: 0, wetness: 0, uphill: 'right' },
    { id: 'hem-da', name: { en: 'Honeystone Gap', vi: 'Hẻm Đá Mật Ong' }, from: 2500, to: 2930, canopy: 0, mist: 0, wetness: 0, uphill: 'both' },
    { id: 'vinh-lam-ngoc', name: { en: 'Sapphire Bay', vi: 'Vịnh Lam Ngọc' }, from: 2930, to: 3520, canopy: 0, mist: 0, wetness: 0, uphill: 'right' },
    { id: 'luon-quanh-vinh', name: { en: 'Bay Sweep', vi: 'Lượn Quanh Vịnh' }, from: 3520, to: 3980, canopy: 0, mist: 0, wetness: 0, uphill: 'right' },
    { id: 'lang-chai', name: { en: 'Fishing Village', vi: 'Làng Chài' }, from: 3980, to: 4840, canopy: 0.1, mist: 0, wetness: 0, uphill: 'right' },
  ],
  barriers: [
    { side: 'left', from: -140, to: 740, kind: 'wbeam' },
    { side: 'left', from: 740, to: 990, kind: 'blocks' },
    { side: 'left', from: 990, to: 1520, kind: 'wbeam' },
    { side: 'left', from: 1520, to: 1890, kind: 'blocks' },
    { side: 'left', from: 1890, to: 2550, kind: 'wbeam' },
    { side: 'left', from: 2550, to: 2935, kind: 'rockcut' },
    // Low blocks with gaps as long as the bay lies below the road.
    { side: 'left', from: 2935, to: 3520, kind: 'blocks' },
    { side: 'left', from: 3520, to: 3930, kind: 'wbeam' },
    { side: 'left', from: 3930, to: 4840, kind: 'parapet' },
    { side: 'right', from: -140, to: 700, kind: 'bank' },
    { side: 'right', from: 700, to: 1180, kind: 'rockcut' },
    { side: 'right', from: 1180, to: 1480, kind: 'concretewall' },
    { side: 'right', from: 1480, to: 1880, kind: 'stoneparapet' },
    { side: 'right', from: 1880, to: 2060, kind: 'bank' },
    { side: 'right', from: 2060, to: 2470, kind: 'rockcut' },
    { side: 'right', from: 2470, to: 2530, kind: 'bank' },
    { side: 'right', from: 2530, to: 3200, kind: 'rockcut' },
    { side: 'right', from: 3200, to: 3430, kind: 'bank' },
    { side: 'right', from: 3430, to: 3640, kind: 'concretewall' },
    { side: 'right', from: 3640, to: 3920, kind: 'bank' },
    { side: 'right', from: 3920, to: 4100, kind: 'rockcut' },
    { side: 'right', from: 4100, to: 4210, kind: 'fence' },
    { side: 'right', from: 4210, to: 4840, kind: 'stoneparapet' },
  ],
  ramps: [],
  checkpoints: [480, 1120, 1880, 2500, 2930, 3520, 3980],
  props: [],
  views: [
    // Everything lower than these lines may stay: thorn scrub, boulders, boats, the roofs on the quay.
    { side: 'left', from: -140, to: 440, drop: 5 },
    { side: 'left', from: 440, to: 690, drop: 6, open: 0.8 },
    { side: 'left', from: 690, to: 1110, drop: 9 },
    { side: 'left', from: 1110, to: 1500, drop: 8 },
    // The beach. A few leaning palms may stand in it.
    { side: 'left', from: 1500, to: 1890, drop: 4, open: 0.85 },
    { side: 'left', from: 1890, to: 2200, drop: 8 },
    { side: 'left', from: 2200, to: 2510, drop: 10 },
    // The bay, from the last block of the gap to the shrine. Nothing at all stands in it.
    { side: 'left', from: 2935, to: 3530, drop: 8 },
    { side: 'left', from: 3530, to: 3930, drop: 9 },
    { side: 'left', from: 3930, to: 4840, drop: 6 },
  ],
  intro: [
    {
      // Over the headland of stacked rocks, the way the race will go: the bay and the village rise behind it.
      duration: 3.2,
      fov: 48,
      eye: [[640, 142, 1560], [556, 138, 1900], [470, 118, 2150]],
      target: [[380, 62, 1900], [120, 24, 2760], [20, 12, 3000]],
    },
    {
      // Down into the white cove.
      duration: 1.7,
      fov: 48,
      eye: [[340, 118, 1322], [236, 74, 1296]],
      target: [[-40, 18, 1400], [-92, 8, 1368]],
    },
    {
      // Along the first straight, down to the grid.
      duration: 1.9,
      fov: 50,
      eye: [[-42, 41, -138], [-17, 33.6, -64]],
      target: [[-6, 29, -30], [0, 28.2, 0]],
    },
  ],
  tips: [
    {
      en: 'Brake early for White Sand Cove, while the road still drops. The parking lot inside the bend is paved: cut across it and hold the drift all the way round the beach.',
      vi: 'Vào Bãi Cát Trắng nhớ phanh sớm, ngay khi còn đang xuống dốc. Bãi đỗ xe phía trong cua cũng trải nhựa: cứ ôm sát vào đó và giữ drift trọn vòng bãi biển.',
    },
    {
      en: 'Save your boost along the beach and spend it on Cactus Climb. Then brake hard: the right-hander at the top is the tightest bend on this road.',
      vi: 'Để dành đà ở bãi biển rồi xả hết trên Dốc Xương Rồng. Nhưng nhớ phanh thật gắt: cua phải trên đỉnh dốc là cua gắt nhất cung đường này.',
    },
    {
      en: 'You can\u2019t see out of Honeystone Gap, but you can trust it. Stay flat out: where the walls end, Sapphire Bay is wide and easy.',
      vi: 'Trong Hẻm Đá Mật Ong chẳng thấy gì phía trước, nhưng cứ tin mà giữ ga. Hết vách đá là Vịnh Lam Ngọc, đường rộng và dễ chạy.',
    },
  ],
  driftTarget: 1600,
  weather: 'tropical-noon',
  available: true,
  medals: { gold: 82, silver: 89, bronze: 101 },
};
