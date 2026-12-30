/** Pictures of Khau Phạ: road QL.32 from Tú Lệ to Mù Cang Chải.  tools/heavy.sh node blender/environments/landmarks/places/khaupha/prints.mjs [preview.png] */
import { C, Sheet, box, descent, nameBoard, painted, placeName, shop, star, text, triangle } from '../../sheet.mjs';

const sheet = new Sheet('khaupha', 1024, 2048);
// The common sheet has w201a, w201b, w202b (as w202), w219 and w228b (as w228).
sheet.signs('w202a', 'w228a', 'w220', 'w230', 'w225', 'r420', 'plate_blind', 's502_100', 's502_400', 's501_1,3 km');
/** The long slope down into the bowl falls by 5 %, so the triangle says so. */
sheet.add('w219', 240, 215, triangle(descent.replace('10%', '5%')), { view: box, age: 0.5 });
sheet.add('plate_slow', 234, 94, `<rect width="300" height="120" rx="8" fill="${C.black}"/><rect x="6" y="6" width="288" height="108" rx="4" fill="#f4f1ea"/>${text('CHẬM', 150, 88, 78, { weight: 850, stretch: 88 })}`, { view: '0 0 300 120', age: 0.5 });
sheet.stones({ road: 'QL.32', towns: [['MÙ CANG CHẢI', 320]], back: ['TÚ LỆ', 269], from: 279, to: 283 });
sheet.add('place', 512, 82, placeName('ĐÈO KHAU PHẠ'));
/** Names of passes and villages stand white on blue along this road. */
const blue = (name, line) => nameBoard(name, line).replaceAll('#1d5a3c', '#1b4a94');
sheet.add('name_pass', 512, 192, blue('ĐÈO KHAU PHẠ', 'Sừng Trời'), { age: 0.4 });
sheet.add('name_view', 512, 192, nameBoard('RUỘNG BẬC THANG', 'Di tích danh thắng', 'brown'), { age: 0.5 });
sheet.add('name_lim', 512, 192, blue('BẢN LÌM', 'Xã Cao Phạ'), { age: 0.6 });
sheet.add('name_tule', 512, 192, blue('TÚ LỆ', 'Hương Nếp'), { age: 0.5 });
sheet.add('shop', 400, 92, shop(400, 92, 'NẾP TÚ LỆ', 'Xôi · Cốm · Thịt trâu', { bg: '#3f5a26' }), { age: 0.7 });
sheet.add('wall_words', 400, 64, painted(400, 64, 'SỬA XE', '#a8322a', 52), { age: 1 });

/** The plate at the end of a bridge: name and kilometre. */
const bridge = (name, km) => `<rect width="300" height="150" rx="6" fill="#f4f1ea"/><rect x="6" y="6" width="288" height="138" rx="4" fill="#1b4a94"/>
  ${text(name, 150, 70, 50, { fill: '#f6f2e4', weight: 850, stretch: 84, max: 260 })}${text(km, 150, 120, 36, { fill: '#f6f2e4', weight: 650, stretch: 92 })}`;
sheet.add('bridge_1', 200, 100, bridge('CẦU SUỐI TÂY 1', 'Km 279 + 604'), { view: '0 0 300 150', age: 0.7 });
sheet.add('bridge_2', 200, 100, bridge('CẦU SUỐI TÂY 2', 'Km 279 + 954'), { view: '0 0 300 150', age: 0.7 });
sheet.add('bridge_3', 200, 100, bridge('CẦU LÌM', 'Km 281 + 616'), { view: '0 0 300 150', age: 0.7 });

// ------------------------------------------------------------------------------------------ canopies

const W = 512;
const H = 112;
const CELLS = 46;
/**
 * A canopy laid flat: the span runs along x, the leading edge is on top. Ribs, a mylar strip in the nose and the shade
 * between the cells are printed; the cells themselves bulge in the model.
 */
function canopy(ground, art) {
  let ribs = '';
  for (let i = 0; i <= CELLS; i++) {
    const x = (i * W) / CELLS;
    ribs += `<rect x="${x - 0.7}" width="1.4" height="${H}" fill="#000" opacity="${i % 3 ? 0.13 : 0.24}"/><rect x="${x + 1.2}" width="1.6" height="${H}" fill="#fff" opacity="0.10"/>`;
  }
  const chord = [18, 44, 74].map((y) => `<rect y="${y}" width="${W}" height="0.8" fill="#000" opacity="0.10"/>`).join('');
  return `<rect width="${W}" height="${H}" fill="${ground}"/>${art}<rect width="${W}" height="4" fill="#fff" opacity="0.35"/><rect y="${H - 3}" width="${W}" height="3" fill="#000" opacity="0.28"/>${chord}${ribs}`;
}
const both = (svg) => `${svg}<g transform="translate(${W} 0) scale(-1 1)">${svg}</g>`;
const tip = (x, slant, fill) => both(`<path d="M0 0 L${x + slant} 0 L${x} ${H} L0 ${H} Z" fill="${fill}"/>`);
const band = (x, w, slant, fill) => both(`<path d="M${x + slant} 0 L${x + w + slant} 0 L${x + w} ${H} L${x} ${H} Z" fill="${fill}"/>`);
const swoosh = (y, h, bend, fill) => `<path d="M0 ${y} Q${W / 2} ${y - bend} ${W} ${y} L${W} ${y + h * 0.4} Q${W / 2} ${y - bend + h * 2} 0 ${y + h * 0.4} Z" fill="${fill}"/>`;
const WINGS = {
  wing_star: canopy('#cf1f1a', `${tip(44, 26, '#a31414')}<path d="${star(W / 2, H / 2 + 5, 48)}" fill="#f8c81a"/>`),
  wing_orange: canopy('#ef6a12', `${tip(70, 40, '#2b2d33')}${band(74, 12, 40, '#f6efe0')}${swoosh(100, 9, 60, '#f9b23a')}`),
  wing_blue: canopy('#1c58b8', `${band(120, 60, 46, '#f3f1ea')}${band(196, 14, 46, '#f3f1ea')}${tip(46, 24, '#123a80')}`),
  wing_yellow: canopy('#f3bd17', `${tip(56, 34, '#d8431c')}${band(62, 9, 34, '#26262a')}${band(150, 26, 34, '#fbe79b')}`),
  wing_green: canopy('#5aa522', `${tip(84, -34, '#1d5f33')}${band(92, 14, -34, '#f1f0dc')}${swoosh(92, 10, -70, '#b7d93a')}`),
  wing_red: canopy('#f2efe8', `${tip(96, 40, '#c8201d')}<path d="M170 0 L342 0 L306 ${H} L206 ${H} Z" fill="#c8201d"/>${band(104, 8, 40, '#33343a')}`),
  wing_violet: canopy('#6a35a8', `${tip(64, 44, '#3b1c70')}${band(72, 20, 44, '#e58bc0')}${swoosh(88, 9, 52, '#f0e8f4')}`),
  wing_ember: canopy('#d4261c', `${tip(60, 20, '#f2efe8')}${band(68, 10, 20, '#35363c')}<path d="M196 0 L316 0 L256 74 Z" fill="#f2efe8"/>`),
  wing_teal: canopy('#17a2a4', `${tip(74, 36, '#12365c')}${band(82, 10, 36, '#f6d342')}${swoosh(96, 9, 58, '#bfeae4')}`),
};
for (const [name, svg] of Object.entries(WINGS)) sheet.add(name, W, H, svg, { age: 0 });
/** The windsock: orange and white in five rings, the mouth on the left. */
sheet.add('windsock', 160, 60, [0, 1, 2, 3, 4].map((i) => `<rect x="${i * 32}" width="32" height="60" fill="${i % 2 ? '#efe9dc' : '#e8590f'}"/>`).join(''), { age: 0.5 });

// ------------------------------------------------------------------------------------------ cloth of the villages

const rows = (h, fn) => { let s = ''; for (let y = 0, i = 0; y < h; i++) { const [d, svg] = fn(y, i); s += svg; y += d; } return s; };
const lozenges = (y, h, n, w, a, b) => Array.from({ length: n }, (_, i) => { const x = ((i + 0.5) * w) / n; const r = w / n / 2; return `<path d="M${x - r} ${y + h / 2} L${x} ${y} L${x + r} ${y + h / 2} L${x} ${y + h} Z" fill="${a}"/><path d="M${x - r * 0.45} ${y + h / 2} L${x} ${y + h * 0.27} L${x + r * 0.45} ${y + h / 2} L${x} ${y + h * 0.73} Z" fill="${b}"/>`; }).join('');
/** Thái weaving: bands of lozenges between narrow stripes on a dark ground. */
sheet.add('brocade', 150, 220, `<rect width="150" height="220" fill="#2a1a24"/>${rows(220, (y, i) => {
  if (i % 2) return [10, `<rect y="${y + 1}" width="150" height="3" fill="#e0a92c"/><rect y="${y + 6}" width="150" height="2" fill="#3f8a4a"/>`];
  const [a, b] = [['#c0302a', '#f0c84a'], ['#e7e0cc', '#b32b52'], ['#d8702a', '#2f5f9a']][(i / 2) % 3];
  return [32, lozenges(y + 1, 30, 6, 150, a, b)];
})}`, { age: 0.5 });
/** Hmông batik: indigo cotton with white wax lines and a red seam. */
sheet.add('batik', 150, 160, `<rect width="150" height="160" fill="#1d2448"/>${rows(120, (y, i) => [20, `<rect y="${y}" width="150" height="1.6" fill="#c9d0de"/>${lozenges(y + 3, 14, 10, 150, i % 2 ? '#a9b6d2' : '#6f82b4', '#1d2448')}`])}
  <rect y="122" width="150" height="8" fill="#b32a3a"/><rect y="133" width="150" height="5" fill="#d8b63a"/><rect y="141" width="150" height="19" fill="#141a36"/>`, { age: 0.6 });
await sheet.save();
