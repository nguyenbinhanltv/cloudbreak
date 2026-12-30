/** Pictures of Mã Pì Lèng: road QL.4C from Đồng Văn to Mèo Vạc.  tools/heavy.sh node blender/environments/landmarks/places/mapileng/prints.mjs [preview.png] */
import { Sheet, nameBoard, painted, placeName, shop, text } from '../../sheet.mjs';

/** Pleated hemp skirt, dyed with indigo: white lines drawn with wax, a sewn hem of coloured strips. Seen as the cloth hangs in its folds. */
function skirt(w, h) {
  const band = (y, t, fill) => `<rect y="${y}" width="${w}" height="${t}" fill="${fill}"/>`;
  const row = (y, step, r, fill) => Array.from({ length: Math.ceil(w / step) + 1 }, (_, i) => `<path d="M${i * step} ${y - r} l${r} ${r} l${-r} ${r} l${-r} ${-r} Z" fill="${fill}"/>`).join('');
  const zig = (y, step, r, c, t) => `<path d="M0 ${y} ${Array.from({ length: Math.ceil(w / step) }, (_, i) => `l${step / 2} ${i % 2 ? r : -r} l${step / 2} ${i % 2 ? -r : r}`).join(' ')}" fill="none" stroke="${c}" stroke-width="${t}"/>`;
  const folds = Array.from({ length: 26 }, (_, i) => `<rect x="${(i * w) / 26}" width="${w / 52}" height="${h}" fill="#04060c" opacity="${0.22 + 0.16 * ((i * 7) % 5) / 5}"/>`).join('');
  return `<rect width="${w}" height="${h}" fill="#1b2747"/>${band(0, 16, '#d8d2c0')}${band(22, 3, '#7f92b8')}
    ${row(44, 15, 5, '#8ea0c4')}${band(56, 2, '#8ea0c4')}${zig(70, 18, 6, '#a9b7d2', 2)}${band(84, 2, '#8ea0c4')}${row(98, 15, 5, '#a9b7d2')}${band(110, 3, '#c9d0dc')}
    ${band(118, 13, '#9e2f27')}${row(124.5, 12, 4, '#e2a53a')}${band(133, 8, '#d9772c')}${band(143, 14, '#23365f')}${zig(150, 14, 4, '#e8e0cc', 2.4)}${band(158, h - 158, '#8c2a30')}${folds}`;
}

/** Figures cut into stone with a chisel: only the shade in the groove and the light on its lower edge, on a ground that lets the stone show. */
const cut = (w, h, s, size) => `<g transform="translate(1.6 2.2)">${text(s, w / 2, h * 0.5 + size * 0.36, size, { fill: '#d8d6cc', weight: 600, stretch: 100, track: 5 })}</g>${text(s, w / 2, h * 0.5 + size * 0.36, size, { fill: '#33312d', weight: 600, stretch: 100, track: 5 })}`;

const sheet = new Sheet('mapileng', 1024, 1280);
// The common sheet has w201a, w201b, w202b (as w202), w219 and w228b (as w228).
sheet.signs('w202a', 'w228a', 'w220', 'w232', 'w230', 'plate_hairpin', 'plate_blind', 's501_1,5 km');
sheet.stones({ road: 'QL.4C', towns: [['MÈO VẠC', 158]], back: ['ĐỒNG VĂN', 136], from: 146, to: 149 });
sheet.add('place', 512, 82, placeName('MÃ PÌ LÈNG'));
sheet.add('name_pass', 512, 192, nameBoard('ĐÈO MÃ PÌ LÈNG', 'Độ cao 1.200 m'), { age: 0.4 });
sheet.add('name_view', 512, 192, nameBoard('SÔNG NHO QUẾ', 'Điểm dừng chân', 'wood'), { age: 0.6 });
sheet.add('shop', 400, 92, shop(400, 92, 'THẮNG CỐ', 'Mèn mén · Rượu ngô', { bg: '#7a2418' }), { age: 0.7 });
sheet.add('wall_words', 400, 64, painted(400, 64, 'MẬT ONG BẠC HÀ', '#2d4f7c', 44), { age: 1 });
sheet.add('board_honey', 336, 118, `<rect width="336" height="118" fill="#d9cba6"/>${text('MẬT ONG', 168, 56, 50, { fill: '#8a2f1c', weight: 850, stretch: 92, max: 312 })}${text('Bạc hà · Ngô nướng', 168, 98, 30, { fill: '#2c3f63', weight: 700, stretch: 92, max: 306 })}`, { age: 0.8 });
sheet.add('skirt', 300, 170, skirt(300, 170), { age: 0.25 });
sheet.add('years', 300, 74, cut(300, 74, '1959 – 1965', 48));
await sheet.save();
