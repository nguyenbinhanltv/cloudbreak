/** Pictures of Vĩnh Hy: road ĐT.702 from Bình Tiên to Vĩnh Hy.  tools/heavy.sh node blender/environments/landmarks/places/vinhhy/prints.mjs [preview.png] */
import { C, Sheet, box, check, descent, feather, mark, nameBoard, painted, placeName, shop, text, torn, triangle } from '../../sheet.mjs';

/** The colours of this track: the blue of the lagoon, white, coral. */
const L = { blue: '#1677b3', deep: '#0f4c78', white: '#f6f3ea', coral: '#f0653f', sun: '#f4bd55' };
const sheet = new Sheet('vinhhy', 2048, 1024);

// ------------------------------------------------------------------------------------------ road signs
// The common sheet has w201a, w201b, w202b (as w202), w219 and w228b (as w228); the slopes there say 10 %, here they are 6, 8 and 9 %.
sheet.signs('w232', 'w230', 'r420');
const slope = (percent, up) => up
  ? `<path d="M228 180 L74 228 L228 228 Z" fill="${C.black}"/>${text(`${percent}%`, 146, 170, 46, { weight: 800, stretch: 80 })}`
  : `<path d="M74 180 L228 228 L74 228 Z" fill="${C.black}"/>${text(`${percent}%`, 156, 170, 46, { weight: 800, stretch: 80 })}`;
if (!descent.includes('10%')) throw new Error('the common picture of W.219 has changed: look whether the slopes here still match');
for (const [name, percent, up] of [['w219_8', 8, false], ['w219_6', 6, false], ['w220', 9, true]]) sheet.add(name, 240, 215, triangle(slope(percent, up)), { view: box, age: 0.5 });
// W.224, a place where people cross: a walker on the stripes.
sheet.add('w224', 240, 215, triangle(`<g fill="${C.black}"><circle cx="150" cy="106" r="10.5"/><path d="M141 120 L160 120 L165 146 L181 156 L176 164 L156 153 L155 164 L172 188 L180 208 L168 212 L156 192 L144 178 L136 198 L118 213 L110 204 L126 188 L134 160 L134 142 L122 152 L118 168 L108 165 L112 145 L132 126 Z"/>
  ${[72, 104, 136, 168, 200].map((x) => `<path d="M${x + 8} 217 L${x + 26} 217 L${x + 24} 231 L${x - 2} 231 Z"/>`).join('')}</g>`), { view: box, age: 0.5 });
sheet.stones({ road: 'ĐT.702', towns: [['VĨNH HY', 19]], back: ['BÌNH TIÊN', 9], from: 14, to: 18 });
// Nothing green grows on a stone here: sun and salt only.
for (const i of sheet.items) if (i.name.startsWith('km')) i.age = 0.5;

// ------------------------------------------------------------------------------------------ the race in the colours of the place
const wave = (y, c, k = 1) => `<path d="M0 ${y} Q128 ${y - 26 * k} 256 ${y} T512 ${y} T768 ${y} T1024 ${y} T1280 ${y} T1536 ${y} L1536 250 L0 250 Z" fill="${c}"/>`;
const banner = (word, track) => `<rect width="1536" height="250" fill="${L.blue}"/>${wave(196, L.deep)}${wave(222, L.coral, 0.8)}
  <path d="M0 0 L210 0 L140 250 L0 250 Z" fill="${L.white}"/><path d="M210 0 L236 0 L166 250 L140 250 Z" fill="${L.coral}"/>
  <path d="M1326 0 L1536 0 L1536 250 L1396 250 Z" fill="${L.white}"/><path d="M1300 0 L1326 0 L1396 250 L1370 250 Z" fill="${L.coral}"/>
  ${text(word, 768, 184, 150, { fill: L.white, weight: 900, stretch: 98, track })}${mark(80, 124, 1.0, L.blue, L.coral)}${mark(1456, 124, 1.0, L.blue, L.coral)}`;
sheet.add('start', 960, 156, banner('XUẤT PHÁT', 3), { view: '0 0 1536 250', age: 0.1 });
sheet.add('finish', 960, 156, `${check(0, 0, 1536, 250, 24, 4, L.blue, L.white)}<path d="M330 0 L1206 0 L1166 250 L370 250 Z" fill="${L.coral}"/>${text('ĐÍCH', 768, 196, 178, { fill: L.white, weight: 900, stretch: 112, track: 22 })}`, { view: '0 0 1536 250', age: 0.1 });
sheet.add('brand', 700, 102, `<rect width="1024" height="150" fill="${L.white}"/><rect y="132" width="1024" height="18" fill="${L.coral}"/>${torn('XÉ MÂY', 512, 112, 104, 236, L.white, L.coral, { fill: L.blue, weight: 900, stretch: 112, rise: 7 })}`, { view: '0 0 1024 150', age: 0.1 });
sheet.add('check', 512, 64, check(0, 0, 512, 64, 16, 2, L.blue, L.white), { age: 0.1 });
sheet.add('feather_red', 112, 448, feather(L.blue, L.white, L.coral, 'XÉ MÂY', 88, 150, 8), { view: '0 0 140 560', age: 0.1 });
sheet.add('feather_white', 112, 448, feather(L.white, L.blue, L.coral, 'XÉ MÂY', 88, 150, 8), { view: '0 0 140 560', age: 0.1 });
sheet.add('feather_dark', 112, 448, feather(L.coral, L.white, L.blue, 'CLOUDBREAK', 66, 178, 6, 82), { view: '0 0 140 560', age: 0.1 });
sheet.add('bunting', 512, 96, [0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<path d="M${i * 64 + 4} 0 L${i * 64 + 60} 0 L${i * 64 + 32} 92 Z" fill="${[L.blue, L.white, L.coral, L.white][i % 4]}"/>`).join('') + `<rect width="512" height="4" fill="${L.white}"/>`, { age: 0.2 });
sheet.add('place', 512, 82, placeName('VĨNH HY').replaceAll(C.graphite, L.blue).replaceAll(C.amber, L.white), { age: 0.2 });

// ------------------------------------------------------------------------------------------ boards
sheet.add('name_view', 400, 150, nameBoard('MŨI SAN HÔ', 'Điểm ngắm cảnh', 'brown'), { view: '0 0 512 192', age: 0.5 });
// The map at the viewpoint: this coast as it is in the game, north up.
sheet.add('map', 420, 300, `<rect width="420" height="300" fill="#efe6cd"/><rect x="8" y="8" width="404" height="284" fill="#3f93b8"/>
  <path d="M8 8 L150 8 L188 40 L236 58 L262 76 L230 96 L196 104 L206 122 L248 124 L300 138 L330 152 L292 170 L240 176 L176 190 L150 214 L158 236 L196 252 L260 262 L330 256 L352 232 L380 222 L392 246 L372 272 L340 292 L8 292 Z" fill="#c9b27a" stroke="#f3ead2" stroke-width="5"/>
  <path d="M8 40 L92 70 L128 128 L108 190 L90 240 L120 292 L8 292 Z" fill="#8f9a5c"/><path d="M60 90 l18 -30 18 30 Z M88 150 l16 -26 16 26 Z M50 200 l20 -32 20 32 Z" fill="#6c7746"/>
  <path d="M120 8 Q190 60 176 100 Q172 120 220 134 Q236 146 196 160 Q150 176 134 206 Q136 236 190 262 Q240 280 330 276" fill="none" stroke="#a8322a" stroke-width="6" stroke-dasharray="14 5"/>
  ${[[214, 74, 'MŨI SAN HÔ'], [300, 112, 'BÃI CÁT TRẮNG'], [250, 214, 'VỊNH LAM NGỌC'], [286, 246, 'LÀNG CHÀI']].map(([x, y, s]) => text(s, x, y, 17, { fill: '#123d57', weight: 800, stretch: 84 })).join('')}
  <circle cx="206" cy="80" r="7" fill="#d63f26" stroke="#fff" stroke-width="2.5"/><path d="M382 26 l10 30 -10 -7 -10 7 Z" fill="#123d57"/>${text('B', 382, 76, 18, { fill: '#123d57', weight: 800 })}
  <rect x="8" y="8" width="404" height="284" fill="none" stroke="#5d3a22" stroke-width="7"/>`, { age: 0.7 });

// Signs over the shops of the village. Kinds of shop and first names only; nobody has a shop like this there.
const signs = [
  ['HẢI SẢN', 'Tôm hùm · Ốc · Mực', '#1c4f78', '#f3d778', '#fbf6e6'], ['TẠP HÓA', 'Nước đá · Mì · Gạo', '#b23a2a', '#f6d06a', '#fff3cf'],
  ['CÀ PHÊ', 'Nhìn ra vịnh', '#3d2a20', '#c99a5c', '#f2d9ae'], ['LƯỚI · CƯỚC', 'Dây neo · Phao', '#e7dfc8', '#1f5f86', '#1f5f86'],
  ['BÁNH CĂN', 'Bún cá · Nước mắm', '#d98a2b', '#ffffff', '#5a1d12'], ['SỬA MÁY TÀU', 'Hàn · Tiện', '#dfe4e2', '#2a4f86', '#a8291c'],
];
signs.forEach(([big, small, bg, frame, fg], i) => sheet.add(i ? `shop${i + 1}` : 'shop', 400, 92, shop(400, 92, big, small, { bg, frame, fg, sub: fg }), { age: 0.7 }));
sheet.add('wall_words', 400, 64, painted(400, 64, 'TÀU ĐÁY KÍNH', '#1f5f86', 48), { age: 1 });
sheet.add('wall_ice', 300, 72, painted(300, 72, 'NƯỚC ĐÁ', '#1f5f86', 58), { age: 1 });
sheet.add('raft_name', 400, 72, painted(400, 72, 'NHÀ HÀNG BÈ', '#f6f1df', 50), { age: 0.8 });

// ------------------------------------------------------------------------------------------ boats: no registration of the real coast
['VH 2174', 'VH 0853', 'VH 1406', 'VH 3391'].forEach((s, i) => sheet.add(i ? `boat_id${i + 1}` : 'boat_id', 240, 48, painted(240, 48, s, '#f7f2e6', 40), { age: 0.7 }));
// The eye of the boats of the south central coast: long, almond-shaped, white on a red field, black pupil high up.
sheet.add('eye', 256, 128, `<path d="M4 74 Q58 6 142 14 Q214 20 252 62 Q196 116 112 116 Q44 114 4 74 Z" fill="#a8291c"/><path d="M18 72 Q66 22 140 26 Q202 32 236 62 Q190 102 114 102 Q52 102 18 72 Z" fill="#f7f3e8"/>
  <circle cx="142" cy="62" r="35" fill="#141414"/><circle cx="142" cy="62" r="35" fill="none" stroke="#2a5f9a" stroke-width="5"/><circle cx="154" cy="50" r="9" fill="#f7f3e8"/>`, { age: 0.6 });
await sheet.save();
