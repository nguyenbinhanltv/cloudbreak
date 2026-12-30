/**
 * Draws every printed or painted picture (road signs, km stones, banners, flags, boat eyes, leaves) on one 2048 sheet.
 *   tools/heavy.sh node blender/environments/landmarks/prints.mjs <out.png>
 * Writes the sheet with transparency and prints.json (name -> [x, y, w, h] in pixels) next to this file.
 * prints.py then weathers it and saves public/textures/landmarks/prints.webp.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { C, bendLeft, box, check, chevron, descent, feather, mark, placeName, render, rocks, root, series, star, stone, svg, text, torn, triangle } from './sheet.mjs';

const here = dirname(fileURLToPath(import.meta.url));

const cells = [];
const html = [];
function cell(name, x, y, w, h, body, view) {
  cells.push([name, [x, y, w, h]]);
  html.push(svg(x, y, w, h, body, view));
}

// ------------------------------------------------------------------------------------------ warning triangles, 875 mm
cell('w201a', 0, 0, 308, 276, triangle(bendLeft), box);
cell('w201b', 308, 0, 308, 276, triangle(`<g transform="translate(300 0) scale(-1 1)">${bendLeft}</g>`), box);
cell('w202', 616, 0, 308, 276, triangle(series), box);
cell('w219', 924, 0, 308, 276, triangle(descent), box);
cell('w228', 1232, 0, 308, 276, triangle(rocks), box);

// ------------------------------------------------------------------------------------------ chevrons, 600 x 900 mm
cell('chevron', 1540, 0, 180, 270, chevron(C.yellow, C.black, C.black));
cell('chevron_red', 1720, 0, 180, 270, chevron(C.red, C.white, C.white));

// ------------------------------------------------------------------------------------------ km stones, 40 x 73 cm
[['905', 'LĂNG CÔ', 9], ['904', 'LĂNG CÔ', 8], ['903', 'LĂNG CÔ', 7], ['902', 'LĂNG CÔ', 6], ['904', 'ĐÀ NẴNG', 21]].forEach(([k, p, d], i) => cell(i < 4 ? `km${k}` : 'km_back', i * 160, 276, 160, 290, stone(k, p, d)));
for (let i = 1; i <= 9; i++) {
  cell(`h${i}`, 800 + ((i - 1) % 5) * 64, 276 + Math.floor((i - 1) / 5) * 84, 64, 84, `<rect width="64" height="84" fill="#ece8dd"/><rect width="64" height="20" fill="#b5342a"/>${text(`H${i}`, 32, 64, 36, { weight: 800, stretch: 80 })}`);
}

// ------------------------------------------------------------------------------------------ ramp boards
const up = (x, y, k, c) => `<path transform="translate(${x} ${y}) scale(${k})" d="M0 -40 L46 10 L46 34 L0 -14 L-46 34 L-46 10 Z" fill="${c}"/>`;
[150, 100, 50].forEach((m, i) =>
  cell(`ramp${m}`, 1124 + i * 300, 276, 300, 290, `<rect width="300" height="290" rx="12" fill="${C.graphite}"/><rect x="8" y="8" width="284" height="274" rx="8" fill="${C.amber}"/><rect x="17" y="17" width="266" height="256" rx="4" fill="${C.graphite}"/>
    ${[0, 1, 2].map((j) => up(62 + 0, 112 - j * 0 + j * 46, 0.78, j === 0 ? C.vermilion : j === 1 ? C.amber : C.white)).join('')}
    ${text('BỆ', 198, 92, 52, { fill: C.white, weight: 850, stretch: 92 })}${text('NHẢY', 198, 152, 52, { fill: C.white, weight: 850, stretch: 84 })}
    <rect x="122" y="186" width="152" height="72" rx="6" fill="${C.amber}"/>${text(`${m} m`, 198, 241, 52, { fill: C.graphite, weight: 850, stretch: 86 })}`));

// ------------------------------------------------------------------------------------------ gantry banners
cell('start', 0, 570, 1536, 250, `<rect width="1536" height="250" fill="${C.vermilion}"/><path d="M0 0 L250 0 L170 250 L0 250 Z" fill="${C.graphite}"/><path d="M250 0 L282 0 L202 250 L170 250 Z" fill="${C.amber}"/>
  <path d="M1286 0 L1536 0 L1536 250 L1366 250 Z" fill="${C.graphite}"/><path d="M1254 0 L1286 0 L1366 250 L1334 250 Z" fill="${C.amber}"/>
  ${text('XUẤT PHÁT', 768, 202, 160, { fill: C.white, weight: 900, stretch: 96, track: 3 })}${mark(92, 122, 1.12)}${mark(1444, 122, 1.12)}`);
cell('finish', 0, 822, 1536, 250, `<rect width="1536" height="250" fill="${C.graphite}"/>${check(0, 0, 330, 250, 8, 6)}${check(1206, 0, 330, 250, 8, 6)}
  <path d="M330 0 L362 0 L362 250 L330 250 Z" fill="${C.vermilion}"/><path d="M1174 0 L1206 0 L1206 250 L1174 250 Z" fill="${C.vermilion}"/>
  ${text('ĐÍCH', 768, 206, 188, { fill: C.white, weight: 900, stretch: 125, track: 26 })}`);
cell('brand', 0, 1074, 1024, 150, `<rect width="1024" height="150" fill="${C.white}"/><rect y="0" width="1024" height="9" fill="${C.vermilion}"/><rect y="141" width="1024" height="9" fill="${C.amber}"/>
  ${mark(92, 78, 0.95, C.amber, C.vermilion)}${torn('CLOUDBREAK', 512, 107, 84, 335, C.white, C.vermilion, { fill: C.graphite, weight: 900, stretch: 106, rise: 4.4 })}${mark(932, 78, 0.95, C.amber, C.vermilion)}`);
cell('check', 1024, 1074, 512, 64, check(0, 0, 512, 64, 16, 2));
cell('place', 1024, 1142, 512, 82, placeName('ĐÈO HẢI VÂN'));
cell('feather_red', 1540, 570, 140, 560, feather(C.vermilion, C.white, C.amber, 'XÉ MÂY', 84, 172, 6.4));
cell('feather_dark', 1684, 570, 140, 560, feather(C.graphite, C.white, C.amber, 'CLOUDBREAK', 56, 178, 4.4, 88));
cell('feather_white', 1828, 570, 140, 560, feather(C.white, C.graphite, C.vermilion, 'XÉ MÂY', 84, 172, 6.4));

// ------------------------------------------------------------------------------------------ stall and shrine
cell('stall', 0, 1228, 560, 130, `<rect width="560" height="130" fill="#1f5a49"/><rect x="6" y="6" width="548" height="118" fill="none" stroke="#f3d778" stroke-width="4"/>
  ${text('QUÁN MÂY', 280, 74, 62, { fill: '#f8e7b0', weight: 900, stretch: 112, track: 5 })}${text('Cà phê · Nước dừa · Trà gừng nóng', 280, 110, 26, { fill: '#ffffff', weight: 600, stretch: 100 })}`);
cell('juice', 560, 1228, 130, 196, `<rect width="130" height="196" rx="6" fill="#f2ead6"/><rect x="5" y="5" width="120" height="186" rx="4" fill="none" stroke="#c8371f" stroke-width="5"/>
  ${text('NƯỚC', 65, 50, 32, { fill: '#c8371f', weight: 900, stretch: 88 })}${text('MÍA', 65, 90, 38, { fill: '#c8371f', weight: 900, stretch: 100 })}
  <path d="M40 178 L40 112 M58 178 L58 104 M76 178 L76 110 M92 178 L92 116" stroke="#5f8f33" stroke-width="10"/><path d="M36 130 H44 M54 126 H62 M72 134 H80 M88 138 H96 M36 152 H44 M54 150 H62 M72 156 H80" stroke="#d8e2a0" stroke-width="3"/>`);
let goods = '<rect width="440" height="130" fill="#2c211a"/>';
for (let r = 0; r < 2; r++) {
  for (let i = 0; i < 22; i++) {
    const c = ['#c23a24', '#d99a2b', '#3f7d3a', '#2f62a8', '#e7ddc6', '#7a2f58', '#e06b2a'][(i * 5 + r * 3) % 7];
    const x = 6 + i * 19.6;
    const y = 60 + r * 62;
    const tall = (i * 7 + r) % 3 === 0;
    goods += tall ? `<rect x="${x}" y="${y - 44}" width="14" height="42" rx="3" fill="${c}"/><rect x="${x + 4}" y="${y - 54}" width="6" height="12" fill="#ddd6c4"/><rect x="${x}" y="${y - 30}" width="14" height="14" fill="#f1e8d2"/>`
      : `<rect x="${x}" y="${y - 30}" width="15" height="28" rx="2" fill="${c}"/><rect x="${x}" y="${y - 21}" width="15" height="9" fill="#f1e8d2" opacity=".85"/>`;
  }
  goods += `<rect y="${60 + r * 62}" width="440" height="6" fill="#8a6844"/>`;
}
cell('goods', 690, 1228, 440, 130, goods);
cell('altar', 1130, 1228, 130, 130, `<rect width="130" height="130" fill="#7c1d14"/><rect x="8" y="8" width="114" height="114" fill="#a92a1c" stroke="#e0b04a" stroke-width="4"/>
  <path d="M65 22 C90 34 92 60 65 74 C38 60 40 34 65 22 Z" fill="#e9bd55"/><circle cx="65" cy="50" r="10" fill="#a92a1c"/><rect x="26" y="98" width="78" height="10" fill="#e0b04a"/><rect x="36" y="78" width="6" height="20" fill="#f4e2b0"/><rect x="88" y="78" width="6" height="20" fill="#f4e2b0"/><circle cx="39" cy="74" r="5" fill="#ffcf5a"/><circle cx="91" cy="74" r="5" fill="#ffcf5a"/>`);
let hammock = '';
['#2f6aa8', '#e9e2d0', '#2f8a6a', '#e9e2d0', '#d0632c', '#e9e2d0', '#2f6aa8', '#efc353'].forEach((c, i) => (hammock += `<rect y="${i * 16.25}" width="130" height="16.6" fill="${c}"/>`));
cell('stripes', 1260, 1228, 130, 130, hammock);
cell('inscription', 1390, 1228, 330, 130, `<rect width="330" height="130" fill="#b9ad94"/><rect x="5" y="5" width="320" height="120" fill="none" stroke="#6d6353" stroke-width="5"/><rect x="13" y="13" width="304" height="104" fill="#a99c82"/>
  <text x="165" y="99" text-anchor="middle" font-size="92" fill="#3d362c" style="font-family:'Songti TC','Kaiti TC','STSong',serif;font-weight:900;letter-spacing:8px">關雲海</text>`);

// ------------------------------------------------------------------------------------------ flags
cell('flag_vn', 1724, 1228, 192, 128, `<rect width="192" height="128" fill="#d3241b"/><path d="${star(96, 64, 38)}" fill="#fdee1e"/>`);
/** The square five-colour flag of village festivals, with its flame-cut fringe. */
let fringe = '';
for (let i = 0; i < 11; i++) {
  const t = 14 + i * 20.7;
  for (const d of [`M${t} 22 L${t + 10} 0 L${t + 20} 22 Z`, `M${t} 234 L${t + 10} 256 L${t + 20} 234 Z`, `M234 ${t} L256 ${t + 10} L234 ${t + 20} Z`]) fringe += `<path d="${d}" fill="#c9301f"/>`;
}
const squares = ['#c9301f', '#e9b32c', '#2c7a4b', '#f1ead6', '#27519a'].map((c, i) => `<rect x="${i ? 8 + i * 21 : 0}" y="${20 + i * 21}" width="${(i ? 228 : 236) - i * 42 - (i ? 0 : 0)}" height="${216 - i * 42}" fill="${c}"/>`).join('');
cell('festival', 0, 1430, 256, 256, `${fringe}${squares}`);
let bunting = `<rect width="512" height="7" fill="#e8e0cc"/>`;
for (let i = 0; i < 8; i++) bunting += `<path d="M${i * 64 + 4} 4 L${i * 64 + 60} 4 L${i * 64 + 32} 94 Z" fill="${[C.vermilion, C.amber, C.white, C.graphite][i % 4]}"/>`;
cell('bunting', 256, 1430, 512, 96, bunting);

// ------------------------------------------------------------------------------------------ boats and train
cell('eye', 256, 1530, 192, 120, `<rect width="192" height="120" fill="none"/><path d="M6 66 C40 8 130 0 186 52 C150 112 60 124 6 66 Z" fill="#b92a1c"/><path d="M20 64 C52 20 124 14 172 52 C138 98 66 106 20 64 Z" fill="#f5f0e2"/><ellipse cx="100" cy="57" rx="29" ry="31" fill="#141414"/><circle cx="110" cy="46" r="7" fill="#f5f0e2"/>`);
cell('boat_id', 448, 1530, 240, 48, `<rect width="240" height="48" fill="none"/>${text('HV 9027', 120, 38, 40, { fill: '#f7f2e6', weight: 800, stretch: 92 })}`);
cell('boat_id2', 448, 1580, 240, 48, `<rect width="240" height="48" fill="none"/>${text('HV 6148', 120, 38, 40, { fill: '#f7f2e6', weight: 800, stretch: 92 })}`);
cell('loco_id', 448, 1632, 200, 64, `<rect width="200" height="64" fill="none"/>${text('VN 907', 100, 50, 50, { fill: '#f7f2e6', weight: 900, stretch: 112 })}`);

const leaves = `
const css = (h, s, l) => 'hsl(' + h + ' ' + s + '% ' + l + '%)';
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function leaf(g, x, y, len, wide, angle, color, vein) {
  g.save(); g.translate(x, y); g.rotate(angle);
  g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(len * .25, -wide, len * .75, -wide * .8, len, 0); g.bezierCurveTo(len * .75, wide * .8, len * .25, wide, 0, 0);
  const q = g.createLinearGradient(0, -wide, 0, wide); q.addColorStop(0, css(color[0], color[1], color[2] + 7)); q.addColorStop(.5, css(color[0], color[1], color[2])); q.addColorStop(1, css(color[0] - 6, color[1], color[2] - 7));
  g.fillStyle = q; g.fill(); if (vein) { g.strokeStyle = css(color[0] - 8, color[1] - 8, color[2] + 13); g.lineWidth = vein; g.beginPath(); g.moveTo(0, 0); g.lineTo(len * .96, 0); g.stroke(); } g.restore();
}
function make(id, w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; const at = window.CELLS[id]; c.style.left = at[0] + 'px'; c.style.top = at[1] + 'px'; document.body.append(c); draw(c.getContext('2d'), w, h); }
make('fern', 256, 256, (g, w, h) => { for (let f = 0; f < 9; f++) { const a0 = -Math.PI / 2 + (f - 4) * .33 + (rnd() - .5) * .1; let x = w / 2, y = h - 4, a = a0; const n = 26, L = 178 + rnd() * 40; for (let i = 0; i < n; i++) { const st = L / n; const x1 = x + Math.cos(a) * st, y1 = y + Math.sin(a) * st; g.strokeStyle = css(72, 38, 24); g.lineWidth = 2.4 * (1 - i / n) + .8; g.beginPath(); g.moveTo(x, y); g.lineTo(x1, y1); g.stroke(); const s = Math.sin(Math.PI * Math.min(1, (i + 3) / n)) * 27 + 3; const c = [84 + rnd() * 14, 46, 23 + rnd() * 9 + (f % 3) * 3]; if (i > 1) { leaf(g, x1, y1, s, 4, a + 1.15, c); leaf(g, x1, y1, s, 4, a - 1.15, c); } x = x1; y = y1; a += (a0 + Math.PI / 2) * .05 + (a0 > -Math.PI / 2 ? .012 : -.012); } } });
make('grass', 256, 256, (g, w, h) => { for (let i = 0; i < 74; i++) { const x = w / 2 + (rnd() - .5) * 92, lean = (x - w / 2) / 46 * .5 + (rnd() - .5) * .6, L = 110 + rnd() * 130; g.fillStyle = css(66 + rnd() * 22, 34 + rnd() * 14, 24 + rnd() * 18); const tx = x + lean * L * .75, ty = Math.max(6, h - L), b = 3.2 + rnd() * 2.6; g.beginPath(); g.moveTo(x - b, h); g.quadraticCurveTo(x + lean * 18 - b * .6, h - L * .6, tx, ty); g.quadraticCurveTo(x + lean * 18 + b * .8, h - L * .55, x + b, h); g.fill(); } });
make('vine', 256, 256, (g, w, h) => { for (let k = 0; k < 3; k++) for (let i = 0; i < 92; i++) { const u = rnd(), v = Math.pow(rnd(), .8); const x = 16 + u * (w - 32), lim = 1 - .55 * Math.abs(Math.sin(u * 9.3 + .6)) ; const y = 8 + v * (h - 34) * lim; const r = 11 + rnd() * 10; const a = Math.PI / 2 + (rnd() - .5) * 1.5; g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-r * .2, -r * 1.0, r * 1.0, -r * .9, r * 1.55, 0); g.bezierCurveTo(r * 1.0, r * .9, -r * .2, r * 1.0, 0, 0); g.fillStyle = css(78 + rnd() * 14, 42, 13 + k * 8 + rnd() * 8); g.fill(); g.strokeStyle = css(74, 40, 24 + k * 9); g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, 0); g.lineTo(r * 1.4, 0); g.stroke(); g.restore(); } });
make('banana', 256, 256, (g, w, h) => { const c = 128; g.fillStyle = css(78, 48, 34); g.beginPath(); g.moveTo(c, 4); g.bezierCurveTo(c + 62, 34, c + 66, 170, c + 10, 250); g.lineTo(c - 10, 250); g.bezierCurveTo(c - 66, 170, c - 62, 34, c, 4); g.fill(); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 15; i++) { const y = 26 + i * 15 + rnd() * 8, s = i % 2 ? 1 : -1; g.beginPath(); g.moveTo(c + s * 80, y - 16); g.lineTo(c + s * (12 + rnd() * 22), y + 6); g.lineTo(c + s * 80, y - 16 + 4 + rnd() * 8); g.fill(); } g.globalCompositeOperation = 'source-atop'; for (let i = 0; i < 46; i++) { g.strokeStyle = i % 2 ? 'rgba(214,226,140,.22)' : 'rgba(20,40,8,.25)'; g.lineWidth = 1.4; const y = 10 + i * 5.4; g.beginPath(); g.moveTo(c, y + 14); g.lineTo(c + 70, y - 14); g.moveTo(c, y + 14); g.lineTo(c - 70, y - 14); g.stroke(); } g.strokeStyle = css(66, 50, 62); g.lineWidth = 5; g.beginPath(); g.moveTo(c, 8); g.lineTo(c, 250); g.stroke(); });
make('shrub', 256, 256, (g, w, h) => { for (let k = 0; k < 4; k++) for (let i = 0; i < 78; i++) { const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * (1 - k * .06); const x = w / 2 + Math.cos(a) * r * 104, y = h * .50 + Math.sin(a) * r * 104 + 12; leaf(g, x, y, 26 + rnd() * 16, 7 + rnd() * 4, a + (rnd() - .5) * 1.6, [76 + rnd() * 26, 40, 11 + k * 7 + rnd() * 9 - (y / h) * 7], 1); } });
`;
const plants = { fern: [768, 1430], grass: [1024, 1430], vine: [1280, 1430], banana: [1536, 1430], shrub: [1792, 1430] };
for (const [k, [x, y]] of Object.entries(plants)) cells.push([k, [x, y, 256, 256]]);

await render(2048, 2048, html.join(''), process.argv[2], `window.CELLS=${JSON.stringify(Object.fromEntries(cells))};${leaves}`);
writeFileSync(join(here, 'prints.json'), JSON.stringify(Object.fromEntries(cells)));
// For the game: models that name their pictures look them up here.
mkdirSync(join(root, 'public/textures/landmarks'), { recursive: true });
writeFileSync(join(root, 'public/textures/landmarks/prints.json'), JSON.stringify({ width: 2048, height: 2048, cells: Object.fromEntries(cells) }));
console.log(`${cells.length} pictures`);
