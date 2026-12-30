/** Pictures of Ô Quy Hồ: road QL.4D from Sa Pa to Tam Đường.  tools/heavy.sh node blender/environments/landmarks/places/oquyho/prints.mjs [preview.png] */
import { C, Sheet, box, descent, nameBoard, painted, placeName, shop, text, triangle } from '../../sheet.mjs';

const sheet = new Sheet('oquyho', 1024, 1536);
const cell = (name, [w, h], body, view, age) => sheet.add(name, w, h, body, { view, age });

// ------------------------------------------------------------------------------------------ road signs
// The common sheet has w201a, w201b, w202b (as w202) and w228b (as w228).
sheet.signs('w202a', 'w228a', 'w222a', 'w245', 'w232', 'plate_fog', 'plate_hairpin');
/** Both long gradients of this road are nine in a hundred. */
const nine = descent.replace('10%', '9%');
const uphill = `<path d="M74 180 L228 228 L74 228 Z" transform="translate(302 0) scale(-1 1)" fill="${C.black}"/>${text('9%', 148, 170, 42, { weight: 800, stretch: 76 })}`;
cell('w219', [240, 215], triangle(nine), box, 0.5);
cell('w220', [240, 215], triangle(uphill), box, 0.6);
cell('plate_gap', [234, 94], `<rect width="300" height="120" rx="8" fill="${C.black}"/><rect x="6" y="6" width="288" height="108" rx="4" fill="#f4f1ea"/>${text('CUA GẤP', 150, 81, 58, { weight: 850, stretch: 78 })}`, '0 0 300 120', 0.5);
/** Fog board, 2.4 x 1.3 m: reflecting yellow, the only board that asks for something before the start. */
const fogBars = [[84, -30], [104, -4], [92, 22], [70, 48]].map(([w, y], i) => `<path d="M${74 - w / 2 + (i % 2) * 8} ${74 + y} q ${w / 8} -13 ${w / 4} 0 t ${w / 4} 0 t ${w / 4} 0 t ${w / 4} 0" fill="none" stroke="${C.black}" stroke-width="8.5" stroke-linecap="round"/>`).join('');
cell('fog_board', [448, 242], `<rect width="448" height="242" rx="14" fill="#f3efe2"/><rect x="7" y="7" width="434" height="228" rx="9" fill="${C.black}"/><rect x="13" y="13" width="422" height="216" rx="6" fill="#efb21c"/>
  <g transform="translate(8 10)">${fogBars}</g>
  ${text('ĐOẠN ĐƯỜNG', 290, 66, 38, { weight: 800, stretch: 82, max: 268 })}${text('CÓ SƯƠNG MÙ', 290, 114, 46, { weight: 880, stretch: 82, max: 268 })}
  <rect x="24" y="150" width="400" height="66" rx="5" fill="${C.black}"/>${text('GIẢM TỐC ĐỘ · BẬT ĐÈN', 224, 196, 36, { fill: '#f6c12c', weight: 820, stretch: 84, max: 380 })}`, undefined, 0.55);
cell('name_bridge', [360, 166], `<rect width="360" height="166" rx="10" fill="#f4f1ea"/><rect x="6" y="6" width="348" height="154" rx="6" fill="${C.blue}"/>${text('CẦU THÁC BẠC', 180, 84, 52, { fill: '#f6f3ea', weight: 850, stretch: 80, max: 318 })}${text('Km 85+488 · QL.4D', 180, 132, 29, { fill: '#f6f3ea', weight: 650, stretch: 92 })}`, undefined, 0.6);
sheet.stones({ road: 'QL.4D', towns: [['TAM ĐƯỜNG', 63]], back: ['SA PA', 103], from: 88, to: 85 });

// ------------------------------------------------------------------------------------------ names
sheet.add('place', 512, 82, placeName('Ô QUY HỒ'));
sheet.add('name_pass', 512, 192, nameBoard('ĐÈO Ô QUY HỒ', 'Độ cao 2.073 m'), { age: 0.4 });
sheet.add('name_view', 512, 192, nameBoard('THÁC BẠC', 'Khu du lịch', 'brown'), { age: 0.5 });
/** Cut letters: the upper edge lies in shade, the lower one catches the sky, red paint is left in the bottom of the cut. */
const cut = (s, y, size, o) => [[-1.4, -2.2, '#3a2420'], [1.2, 2.6, '#e4e0d4'], [0, 0, '#a32a1c']].map(([dx, dy, fill]) => text(s, 150 + dx, y + dy, size, { ...o, fill })).join('');
cell('stele', [256, 317], `<rect width="300" height="372" fill="none"/>
  ${cut('ĐÈO', 74, 50, { weight: 800, stretch: 100, track: 10 })}${cut('Ô QUY HỒ', 148, 66, { weight: 880, stretch: 84, max: 288 })}
  <path d="M60 176 H240" stroke="#5a2a20" stroke-width="3.5"/><path d="M60 179.5 H240" stroke="#ddd8ca" stroke-width="1.6"/>
  ${cut('BIỂN MÂY', 230, 46, { weight: 760, stretch: 92, track: 3, max: 270 })}
  ${cut('2.073 m', 288, 34, { weight: 700, stretch: 96 })}
  <path d="M70 352 q 20 -17 40 0 t 40 0 t 40 0 t 40 0" fill="none" stroke="#7a2a1e" stroke-width="5" stroke-linecap="round"/><path d="M92 330 q 14 -13 29 0 t 29 0 t 29 0 t 29 0" fill="none" stroke="#7a2a1e" stroke-width="4.4" stroke-linecap="round"/>`, '0 0 300 372', 0.75);

// ------------------------------------------------------------------------------------------ boards of the houses
sheet.add('shop', 400, 92, shop(400, 92, 'ĐỒ NƯỚNG', 'Trứng · Ngô · Khoai', { bg: '#23435a' }), { age: 0.7 });
sheet.add('shop_tea', 400, 92, shop(400, 92, 'TRÀ GỪNG NÓNG', 'Thịt xiên · Cơm lam · Mì trứng', { bg: '#7c2f22', stretch: 84 }), { age: 0.85 });
sheet.add('wall_words', 400, 64, painted(400, 64, 'CÁ HỒI SA PA', '#2d4f7c', 48), { age: 1 });
cell('post_name', [320, 74], `<rect width="320" height="74" fill="#1f5238"/><rect x="5" y="5" width="310" height="64" fill="none" stroke="#e9dfb4" stroke-width="3"/>${text('TRẠM KIỂM LÂM', 160, 41, 32, { fill: '#f3e9bf', weight: 850, stretch: 88, max: 290 })}${text('Ô QUY HỒ', 160, 62, 17, { fill: '#f3e9bf', weight: 650, track: 3 })}`, undefined, 0.7);
/** The half dial that stands at the edge of every forest: how likely it is to burn today. In this fog the hand rests on I. */
const wedge = (i, fill) => {
  const [a, b] = [Math.PI - (i * Math.PI) / 5, Math.PI - ((i + 1) * Math.PI) / 5];
  const at = (r, t) => `${150 + r * Math.cos(t)} ${150 - r * Math.sin(t)}`;
  const m = (a + b) / 2;
  return `<path d="M150 150 L${at(138, a)} A138 138 0 0 1 ${at(138, b)} Z" fill="${fill}" stroke="#23231f" stroke-width="2.5"/>${text(['I', 'II', 'III', 'IV', 'V'][i], 150 + 112 * Math.cos(m), 150 - 112 * Math.sin(m) + 10, 28, { weight: 850 })}`;
};
cell('fire_dial', [240, 176], `<path d="M4 154 A146 146 0 0 1 296 154 V220 H4 Z" fill="#efe9d8"/>${['#4c8b4e', '#4f83b4', '#e4c02f', '#dd7a24', '#c0281c'].map((c, i) => wedge(i, c)).join('')}
  <circle cx="150" cy="150" r="60" fill="#efe9d8" stroke="#23231f" stroke-width="2.5"/>${text('CẤP DỰ BÁO', 150, 122, 17, { weight: 800, stretch: 84 })}${text('CHÁY RỪNG', 150, 142, 17, { weight: 800, stretch: 84 })}
  <path d="M154 154 L44 116 L147 146 Z" fill="#1c1c1a"/><circle cx="150" cy="150" r="7" fill="#1c1c1a"/>${text('CẤM LỬA', 150, 200, 38, { fill: '#b3231a', weight: 900, stretch: 100, track: 4 })}`, '0 0 300 220', 0.75);
cell('to_falls', [256, 78], `<path d="M4 4 H216 L252 39 L216 74 H4 Z" fill="#6b4c30"/><path d="M4 26 H238 M4 50 H240" stroke="#3b2817" stroke-width="2.5"/>${text('LỐI LÊN THÁC', 112, 50, 32, { fill: '#f1e2b6', weight: 800, stretch: 86, max: 196 })}`, undefined, 0.9);

// ------------------------------------------------------------------------------------------ wind flags: three of each colour, the free end torn
const frayed = (w, h, seed, fill) => {
  let k = seed;
  const rnd = () => ((k = (k * 16807) % 2147483647) % 1000) / 1000;
  let d = `M0 0 L${w * 0.72} 0`;
  const threads = [];
  for (let y = 0; y < h; y += 5) {
    const deep = w * (0.70 + 0.16 * rnd() - (rnd() < 0.18 ? 0.24 : 0));
    d += ` L${deep} ${y + 1} L${deep - 7 * rnd()} ${y + 4}`;
    if (rnd() < 0.62) threads.push(`<path d="M${deep - 14} ${y + 2} q ${10 + 8 * rnd()} ${-5 + 10 * rnd()} ${18 + w * 0.14 * rnd()} ${-3 + 7 * rnd()}" fill="none" stroke="${fill}" stroke-width="${1.3 + rnd()}"/>`);
  }
  return `<path d="${d} L0 ${h} Z" fill="${fill}"/>${threads.join('')}<path d="M${w * 0.2} ${h * 0.3} q 8 3 15 0 M${w * 0.42} ${h * 0.66} l 12 2" stroke="#00000055" stroke-width="2" fill="none"/>`;
};
[['wind_red', '#c0301f'], ['wind_yellow', '#e2ac2b'], ['wind_faded', '#c9705a']].forEach(([name, fill], i) => cell(name, [128, 84], frayed(128, 84, 7919 * (i + 3), fill), undefined, 0.6));
await sheet.save();
