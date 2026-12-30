/** Pictures of Ngoạn Mục: road QL.27 from Đơn Dương to Sông Pha.  tools/heavy.sh node blender/environments/landmarks/places/ngoanmuc/prints.mjs [preview.png] */
import { C, Sheet, check, feather, mark, nameBoard, painted, placeName, shop, text, torn } from '../../sheet.mjs';

const sheet = new Sheet('ngoanmuc', 2048, 1280);
// The common sheet has w201a, w201b, w202b (as w202), w219 and w228b (as w228).
sheet.signs('w202a', 'w228a', 'w245', 'p125', 'r420', 'plate_hairpin', 'plate_blind');
sheet.stones({ road: 'QL.27', towns: [['SÔNG PHA', 20]], back: ['ĐƠN DƯƠNG', 10], from: 16, to: 19 });
sheet.add('name_pass', 512, 192, nameBoard('ĐÈO NGOẠN MỤC', 'Dài 18,5 km · Dốc 9 %'), { age: 0.4 });
sheet.add('name_view', 512, 192, nameBoard('ĐƯỜNG ỐNG', 'Nhà máy thuỷ điện'), { age: 0.5 });
sheet.add('shop', 400, 92, shop(400, 92, 'QUÁN CƠM', 'Cà phê · Nước mát', { bg: '#1f5a49' }), { age: 0.7 });
sheet.add('wall_words', 400, 64, painted(400, 64, 'RỬA XE', '#a8322a', 52), { age: 1 });
sheet.add('plate_bends', 234, 94, `<rect width="234" height="94" rx="6" fill="#e9e5da"/><rect x="4" y="4" width="226" height="86" rx="4" fill="none" stroke="#1b1b1b" stroke-width="5"/>${text('5 CUA', 117, 66, 56, { fill: C.black, weight: 800, stretch: 88 })}`, { age: 0.5 });
sheet.add('plate_nine', 234, 94, `<rect width="234" height="94" rx="6" fill="#e9e5da"/><rect x="4" y="4" width="226" height="86" rx="4" fill="none" stroke="#1b1b1b" stroke-width="5"/>${text('9 %', 117, 68, 60, { fill: C.black, weight: 800, stretch: 88 })}`, { age: 0.5 });
sheet.add('coconut', 400, 92, shop(400, 92, 'NƯỚC DỪA', 'Mía đá · Trà nóng', { bg: '#7a4a22' }), { age: 0.7 });
sheet.add('fruit', 400, 92, shop(400, 92, 'TRÁI CÂY', 'Sầu riêng · Bưởi · Chôm chôm', { bg: '#39602c' }), { age: 0.7 });
sheet.add('grocer', 400, 92, shop(400, 92, 'TẠP HOÁ', 'Gạo · Mắm · Đồ khô', { bg: '#8c2f22' }), { age: 0.8 });
sheet.add('repair', 400, 64, painted(400, 64, 'VÁ XE', '#22506e', 52), { age: 1 });
// The rack railway: the name of the station in old enamel, the number over the tunnel cut in stone.
sheet.add('station', 420, 74, painted(420, 74, 'SÔNG PHA', '#3a4a5c', 58, { track: 10 }), { age: 1 });
sheet.add('tunnel', 220, 74, painted(220, 74, 'HẦM SỐ 2', '#33291d', 42, { track: 3 }), { age: 0.8 });
sheet.add('danger', 120, 105, `<path d="M60 3 L117 102 L3 102 Z" fill="#f1b51c" stroke="#1b1b1b" stroke-width="5" stroke-linejoin="round"/><path d="M66 30 L45 66 L60 66 L51 93 L79 56 L63 56 L73 30 Z" fill="#1b1b1b"/>`, { age: 0.6 });
// The race in the colours of this road: pine green, copper, white. The ridge on the banners falls from left to right.
const L = { copper: '#b8622e', pine: '#1f3a2c', deep: '#16291f', white: '#f3eee2' };
const banner = (word, track) => `<rect width="1536" height="250" fill="${L.pine}"/><path d="M0 96 L420 140 L700 188 L1010 206 L1536 238 L1536 250 L0 250 Z" fill="${L.deep}"/><path d="M0 60 L430 122 L706 176 L1016 198 L1536 232 L1536 240 L1016 208 L700 188 L420 140 L0 84 Z" fill="${L.copper}"/>
  <path d="M0 0 L210 0 L140 250 L0 250 Z" fill="${L.white}"/><path d="M210 0 L236 0 L166 250 L140 250 Z" fill="${L.copper}"/>
  <path d="M1326 0 L1536 0 L1536 250 L1396 250 Z" fill="${L.white}"/><path d="M1300 0 L1326 0 L1396 250 L1370 250 Z" fill="${L.copper}"/>
  ${text(word, 768, 184, 150, { fill: L.white, weight: 900, stretch: 98, track })}${mark(80, 124, 1.0, L.pine, L.copper)}${mark(1456, 124, 1.0, L.pine, L.copper)}`;
sheet.add('start', 960, 156, banner('XUẤT PHÁT', 3), { view: '0 0 1536 250', age: 0.15 });
sheet.add('finish', 960, 156, `${check(0, 0, 1536, 250, 24, 4, L.pine, L.white)}<path d="M330 0 L1206 0 L1166 250 L370 250 Z" fill="${L.copper}"/>${text('ĐÍCH', 768, 196, 178, { fill: L.white, weight: 900, stretch: 112, track: 22 })}`, { view: '0 0 1536 250', age: 0.15 });
sheet.add('brand', 700, 102, `<rect width="1024" height="150" fill="${L.white}"/><rect y="132" width="1024" height="18" fill="${L.copper}"/>${torn('XÉ MÂY', 512, 112, 104, 236, L.white, L.copper, { fill: L.pine, weight: 900, stretch: 112, rise: 7 })}`, { view: '0 0 1024 150', age: 0.15 });
sheet.add('check', 512, 64, check(0, 0, 512, 64, 16, 2, L.pine, L.white), { age: 0.15 });
sheet.add('bunting', 512, 96, [0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<path d="M${i * 64 + 4} 0 L${i * 64 + 60} 0 L${i * 64 + 32} 92 Z" fill="${[L.copper, L.white, L.pine, L.white][i % 4]}"/>`).join('') + `<rect width="512" height="4" fill="${L.white}"/>`, { age: 0.25 });
sheet.add('place', 512, 82, placeName('NGOẠN MỤC').replaceAll(C.graphite, L.pine).replaceAll(C.amber, L.white), { age: 0.2 });
sheet.add('feather_red', 112, 448, feather(L.copper, L.white, L.pine, 'XÉ MÂY', 88, 150, 8), { view: '0 0 140 560', age: 0.15 });
sheet.add('feather_white', 112, 448, feather(L.white, L.pine, L.copper, 'XÉ MÂY', 88, 150, 8), { view: '0 0 140 560', age: 0.15 });
sheet.add('feather_dark', 112, 448, feather(L.pine, L.white, L.copper, 'CLOUDBREAK', 66, 178, 6, 82), { view: '0 0 140 560', age: 0.15 });
// Along the pipes: height above the sea at the six meetings, the clear height below them, numbers of the anchor blocks.
for (const [i, h] of [473, 398, 370, 343, 314, 243].entries()) {
  sheet.add(`cao${h}`, 320, 160, `<rect width="320" height="160" fill="#e9e5da"/><rect x="5" y="5" width="310" height="150" fill="none" stroke="#1b1b1b" stroke-width="4"/>
    ${text('CAO ĐỘ', 160, 48, 34, { fill: C.black, weight: 700, track: 7 })}${text(String(h), 143, 138, 94, { fill: C.black, weight: 800, track: 3 })}${text('m', 254, 138, 42, { fill: C.black, weight: 700 })}`, { age: 0.55 + 0.05 * (i % 3) });
}
sheet.add('clear55', 250, 130, `<rect width="250" height="130" fill="#e9e5da"/><rect x="4" y="4" width="242" height="122" fill="none" stroke="#c42a1c" stroke-width="8"/>${text('5,5 m', 125, 92, 78, { fill: C.black, weight: 800, stretch: 92 })}`, { age: 0.5 });
for (let n = 1; n <= 12; n++) sheet.add(`mn${n}`, 160, 74, painted(160, 74, `MN ${n}`, '#171512', 62), { age: 0.7 });
// Nothing green grows on a stone here: dust and sun only.
for (const i of sheet.items) if (i.name.startsWith('km')) i.age = 0.5;
await sheet.save();
