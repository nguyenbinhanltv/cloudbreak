/**
 * Draws sheets of printed and painted pictures: road signs after QCVN 41, kilometre stones, place names, shop signs.
 * prints.mjs draws the common sheet with it. Every place may have a sheet of its own:
 *
 *   // blender/environments/landmarks/places/vinhhy/prints.mjs
 *   import { Sheet, placeName, shop } from '../../sheet.mjs';
 *   const sheet = new Sheet('<track id>', 1024, 1024);
 *   sheet.signs('w202a', 'w202b', 'w220', 'plate_hairpin');
 *   sheet.stones({ road: 'ĐT.702', towns: [['THỊ TRẤN', 40]], back: ['LÀNG CŨ', 0], from: 24, to: 29 });
 *   sheet.add('place', 512, 82, placeName('ĐÈO CAO'));
 *   await sheet.save();
 *
 *   tools/heavy.sh node blender/environments/landmarks/places/vinhhy/prints.mjs
 *
 * It writes public/textures/<track id>/prints.webp and prints.json. A picture with the name of a common one replaces it on
 * every model: `place` hangs on the back of the gantry over the start.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = dirname(fileURLToPath(import.meta.url));
export const root = join(here, '../../..');
const font = (name) => `data:font/woff2;base64,${readFileSync(join(root, 'node_modules/@fontsource-variable/archivo/files', name)).toString('base64')}`;
/** The colours of the race and of the road signs. */
export const C = { graphite: '#23262a', vermilion: '#d63f26', white: '#f4eddd', amber: '#f0a637', yellow: '#f6bb1c', red: '#c42a1c', black: '#141414', blue: '#1d4fa3' };

/** One line of text. size in pixels; o: anchor, fill, weight 100..900, stretch 62..125, track (letter spacing), italic, max (pixels: longer lines are squeezed). */
export const text = (s, x, y, size, o = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}" text-anchor="${o.anchor ?? 'middle'}" fill="${o.fill ?? C.black}" style="font-weight:${o.weight ?? 700};font-stretch:${o.stretch ?? 100}%;letter-spacing:${o.track ?? 0}px;${o.italic ? 'font-style:italic;' : ''}" ${o.max ? `data-max="${o.max}"` : o.extra ?? ''}>${s}</text>`;

// ------------------------------------------------------------------------------------------ road signs

const T = 'M150 22 L280 247 Q284 254 276 254 L24 254 Q16 254 20 247 Z';
/** A warning triangle, side 288 px, in a cell of 308 x 276 with the viewBox `box`. */
export const triangle = (symbol) => `
  <path d="${T}" fill="${C.red}" stroke="${C.red}" stroke-width="26" stroke-linejoin="round"/>
  <path d="M150 58 L252 234 L48 234 Z" fill="${C.yellow}" stroke="${C.yellow}" stroke-width="9" stroke-linejoin="round"/>${symbol}`;
export const S = `fill="none" stroke="${C.black}" stroke-width="17"`;
export const box = '-4 -4 308 276';
export const bendLeft = `<path d="M158 226 L158 176 Q158 150 132 133" ${S}/><path d="M146 110 L103 116 L124 153 Z" fill="${C.black}"/>`;

const flip = (svg) => `<g transform="translate(300 0) scale(-1 1)">${svg}</g>`;
export const series = `<path d="M166 228 L166 214 Q166 200 152 193 Q132 184 132 172 Q132 160 150 152 Q166 145 166 132 L166 124" ${S}/><path d="M144 128 L166 88 L188 128 Z" fill="${C.black}"/>`;
export const descent = `<path d="M74 180 L228 228 L74 228 Z" fill="${C.black}"/>${text('10%', 154, 170, 42, { weight: 800, stretch: 76 })}`;
export const rocks = `
  <path d="M178 108 L196 138 L206 150 L212 172 L226 190 L236 228 L150 228 L168 206 L164 184 L176 166 L170 140 Z" fill="${C.black}"/>
  <path d="M146 142 l12 -5 9 8 -3 12 -13 3 -8 -8 Z M126 170 l13 -3 7 9 -5 11 -13 1 -6 -9 Z M140 194 l9 -2 5 7 -4 8 -9 0 -5 -7 Z M100 204 l15 -5 11 8 -2 13 -16 4 -11 -9 Z M120 218 l8 -2 5 6 -4 6 -8 0 Z" fill="${C.black}"/>`;
const hill = `<path d="M74 180 L228 228 L74 228 Z" transform="translate(302 0) scale(-1 1)" fill="${C.black}"/>`;
const person = (x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})"><circle cx="0" cy="-34" r="7.5"/><path d="M-6 -24 L7 -24 L10 -4 L20 4 L17 9 L4 2 L4 6 L14 24 L22 38 L15 41 L4 24 L-4 14 L-8 28 L-20 40 L-25 35 L-14 22 L-9 -2 L-9 -10 L-19 -2 L-22 -7 Z"/></g>`;

/** Symbols of the warning triangles by their number in QCVN 41. Slopes and rocks: the mountain stands on the left for a, on the right for b. */
const WARNINGS = {
  w201a: () => bendLeft,
  w201b: () => flip(bendLeft),
  w202a: () => flip(series),
  w202b: () => series,
  w219: () => descent,
  w220: () => `${hill}${text('10%', 148, 170, 42, { weight: 800, stretch: 76 })}`,
  w221: () => `<path d="M62 226 L62 214 Q92 214 104 190 Q118 162 134 190 Q144 212 154 212 Q164 212 174 190 Q190 162 204 190 Q216 214 240 214 L240 226 Z" fill="${C.black}"/>`,
  w222a: () => `<g fill="${C.black}"><path d="M128 100 L172 100 L180 126 L186 128 L186 154 L114 154 L114 128 L120 126 Z"/><rect x="118" y="154" width="14" height="12"/><rect x="168" y="154" width="14" height="12"/></g><path d="M136 176 Q112 190 132 202 Q150 214 124 230 M178 176 Q154 190 174 202 Q192 214 166 230" fill="none" stroke="${C.black}" stroke-width="9"/><path d="M130 106 L170 106 L174 124 L126 124 Z" fill="${C.yellow}"/>`,
  w225: () => `<g fill="${C.black}">${person(128, 178, 1.12)}${person(182, 184, 0.98)}</g>`,
  w228a: () => flip(rocks),
  w228b: () => rocks,
  w230: () => `<path fill="${C.black}" d="M78 158 Q74 146 84 144 Q78 132 66 130 Q84 120 96 138 Q106 134 116 140 L190 140 Q212 140 214 160 L222 192 L214 194 L208 172 L206 196 L212 222 L202 222 L194 198 L190 186 L140 188 L138 200 L142 222 L132 222 L126 200 L120 222 L110 222 L112 194 L106 176 Q98 172 92 178 L80 176 Q74 168 78 158 Z"/>`,
  w231: () => `<path fill="${C.black}" d="M96 118 L88 96 M96 118 Q92 126 82 130 L84 138 L98 140 L112 162 L108 186 L88 206 L94 212 L120 192 L128 178 L172 176 L196 196 L222 206 L224 198 L204 186 L194 166 Q204 150 194 146 L130 146 L114 126 L108 116 L118 96 L112 92 L104 106 L102 88 L95 88 L97 108 L84 90 L78 94 L92 116 Z"/>`,
  w232: () => `<path fill="${C.black}" d="M92 116 L104 112 L104 228 L92 228 Z M108 120 L218 142 L218 164 L108 172 Z"/><path fill="${C.yellow}" d="M132 124 L150 128 L150 170 L132 172 Z M172 132 L190 136 L190 167 L172 168 Z"/>`,
  w233: () => `<path fill="${C.black}" d="M138 104 L162 104 L157 184 L143 184 Z"/><circle cx="150" cy="206" r="13" fill="${C.black}"/>`,
  w245: () => `${text('ĐI', 150, 172, 46, { weight: 850, stretch: 84 })}${text('CHẬM', 150, 220, 50, { weight: 850, stretch: 78 })}`,
};
const disc = (rim, fill, svg) => `<circle cx="150" cy="150" r="146" fill="${rim}"/><circle cx="150" cy="150" r="112" fill="${fill}"/>${svg}`;
const blue = (w, h, svg, bg = C.blue) => `<rect width="${w}" height="${h}" rx="14" fill="#f4f1ea"/><rect x="7" y="7" width="${w - 14}" height="${h - 14}" rx="9" fill="${bg}"/>${svg}`;
const plate = (svg) => `<rect width="300" height="120" rx="8" fill="${C.black}"/><rect x="6" y="6" width="288" height="108" rx="4" fill="#f4f1ea"/>${svg}`;
const upwards = (x) => `<path d="M${x} 26 L${x + 20} 56 L${x + 7} 56 L${x + 7} 96 L${x - 7} 96 L${x - 7} 56 L${x - 20} 56 Z" fill="${C.black}"/>`;

/** [width, height, drawing, viewBox] of a sign or plate by its name. */
function draw(name) {
  if (WARNINGS[name]) return [308, 276, triangle(WARNINGS[name]()), box];
  const [kind, a] = name.split('_');
  // Speed limits: p127_40.
  if (kind === 'p127') return [256, 256, disc(C.red, '#f4f1ea', text(a, 150, 204, 150, { weight: 850, stretch: 78 })), '0 0 300 300'];
  if (name === 'p125') return [256, 256, disc(C.red, '#f4f1ea', `<g transform="translate(150 158)">${[[-46, C.red], [46, C.black]].map(([x, c]) => `<path transform="translate(${x} 0)" d="M-26 -34 L26 -34 L34 -4 L38 0 L38 34 L-38 34 L-38 0 L-34 -4 Z M-32 34 h16 v14 h-16 Z M16 34 h16 v14 h-16 Z" fill="${c}"/>`).join('')}</g>`), '0 0 300 300'];
  if (kind === 'r420') return [320, 214, blue(320, 214, `<path d="M34 166 V108 L62 84 L90 108 V92 H146 V60 L176 40 L206 60 V104 L236 80 L286 116 V166 Z" fill="#f4f1ea"/><path d="M52 122 h20 v20 h-20 Z M106 108 h24 v16 h-24 Z M164 74 h24 v20 h-24 Z M164 108 h24 v20 h-24 Z M226 118 h24 v22 h-24 Z" fill="${C.blue}"/><rect x="24" y="166" width="272" height="8" fill="#f4f1ea"/>`)];
  // Plates below a sign: how far it is (s502_100), how long it lasts (s501_2 km), and what to expect.
  if (kind === 's502') return [300, 120, plate(text(`${a} m`, 150, 86, 74, { weight: 850, stretch: 88 }))];
  if (kind === 's501') return [300, 120, plate(`${upwards(38)}${upwards(262)}${text(a, 150, 84, 62, { weight: 850, stretch: 80 })}`)];
  if (name === 'plate_hairpin') return [300, 120, plate(text('CUA TAY ÁO', 150, 78, 50, { weight: 850, stretch: 72 }))];
  if (name === 'plate_blind') return [300, 120, plate(text('BÓP CÒI', 150, 80, 60, { weight: 850, stretch: 80 }))];
  if (name === 'plate_fog') return [300, 120, plate(text('SƯƠNG MÙ', 150, 78, 54, { weight: 850, stretch: 74 }))];
  throw new Error(`no drawing for the sign ${name}; there are ${Object.keys(WARNINGS).join(' ')} p125 p127_<km/h> r420 s501_<length> s502_<metres> plate_hairpin plate_blind plate_fog`);
}

// ------------------------------------------------------------------------------------------ stones, boards, names

export const chevron = (bg, fg, rim) => `<rect width="180" height="270" rx="10" fill="${rim}"/><rect x="7" y="7" width="166" height="256" rx="6" fill="${bg}"/>
  <path d="M34 26 L92 26 L156 135 L92 244 L34 244 L98 135 Z" fill="${fg}"/>`;
/** Kilometre stone, 40 x 73 cm, cell 160 x 290: road number, kilometre, next town and how far it is. */
export const stone = (km, place, dist, road = 'QL.1') => `<path d="M0 290 L0 78 A80 78 0 0 1 160 78 L160 290 Z" fill="#ece8dd"/><path d="M0 84 L0 78 A80 78 0 0 1 160 78 L160 84 Z" fill="#b5342a"/>
  ${text(road, 80, 38, 21, { fill: '#f7f2e6', weight: 700, stretch: 95 })}${text(`KM ${km}`, 80, 72, 32, { fill: '#f7f2e6', weight: 800, stretch: 82 })}
  ${text(place, 80, 142, place.length > 7 ? 29 : 32, { weight: 800, stretch: 76, max: 146 })}${text(`${dist}`, 80, 226, 74, { weight: 800, stretch: 88 })}${text('km', 80, 262, 28, { weight: 700 })}`;
/** The name of the place in the colours of the race, for the back of the start gantry (cell 512 x 82, named `place`). */
export const placeName = (s) => `<rect width="512" height="82" fill="${C.graphite}"/>${text(s, 256, 62, 54, { fill: C.amber, weight: 800, stretch: s.length > 13 ? 88 : 108, track: s.length > 13 ? 2 : 6, max: 470 })}`;
/**
 * The large sign at a pass or a view (cell 512 x 192, for the model `sign_name`): name and a line below, such as
 * "Độ cao 1.200 m". `look`: 'green' as the road authority paints them, 'brown' for places to visit, 'wood' carved in planks.
 */
export const nameBoard = (name, line = '', look = 'green') => {
  const [bg, fg, small] = { green: ['#1d5a3c', '#f6f2e4', '#f6f2e4'], brown: ['#5d3a22', '#f8efd8', '#f0c469'], wood: ['#7d5a38', '#f4e3b4', '#f4e3b4'] }[look];
  const grain = look === 'wood' ? [38, 77, 115, 154].map((y) => `<rect y="${y}" width="512" height="3" fill="#3f2a18"/>`).join('') : `<rect x="8" y="8" width="496" height="176" rx="10" fill="none" stroke="${fg}" stroke-width="5"/>`;
  const wide = name.length > 11 ? 78 : 96;
  return `<rect width="512" height="192" rx="14" fill="${bg}"/>${grain}${text(name, 256, line ? 104 : 124, name.length > 15 ? 58 : 72, { fill: fg, weight: 850, stretch: wide, max: 456 })}${line ? text(line, 256, 156, 34, { fill: small, weight: 600, stretch: 96, max: 456 }) : ''}`;
};
/** Shop sign (cell w x h): big line, small line, colours of ground, frame and writing. */
export const shop = (w, h, big, small, o = {}) => {
  const { bg = '#1f5a49', frame = '#f3d778', fg = '#f8e7b0', sub = '#ffffff', size = h * 0.48, stretch = 100 } = o;
  return `<rect width="${w}" height="${h}" fill="${bg}"/><rect x="6" y="6" width="${w - 12}" height="${h - 12}" fill="none" stroke="${frame}" stroke-width="4"/>
    ${text(big, w / 2, small ? h * 0.57 : h * 0.5 + size * 0.36, size, { fill: fg, weight: 900, stretch, track: 2, max: w - 40 })}${small ? text(small, w / 2, h * 0.85, h * 0.2, { fill: sub, weight: 600, max: w - 40 }) : ''}`;
};
/** Writing painted on a wall by hand, without a ground of its own (transparent). */
export const painted = (w, h, s, fill = '#a8322a', size = h * 0.72, o = {}) => `<rect width="${w}" height="${h}" fill="none"/>${text(s, w / 2, h * 0.5 + size * 0.36, size, { fill, weight: 800, stretch: 88, max: w - 8, ...o })}`;

// ------------------------------------------------------------------------------------------ race and flags

export const check = (x, y, w, h, n, rows, a = C.graphite, b = C.white) => {
  let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${b}"/>`;
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) if ((i + j) % 2) s += `<rect x="${x + (i * w) / n}" y="${y + (j * h) / rows}" width="${w / n + 0.4}" height="${h / rows + 0.4}" fill="${a}"/>`;
  return s;
};
/** The mark of the game: a streak of light over a ridge. */
export const mark = (x, y, k, a = C.amber, b = C.vermilion) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-60 26 L-18 -20 L4 6 L20 -10 L60 26 Z" fill="${b}"/><path d="M-66 8 Q0 -46 70 -34 Q6 -30 -66 8 Z" fill="${a}"/></g>`;
/** The name with the streak of light torn through it, as in the logo (src/ui/wordmark.ts): a cut in the colour of the cloth with the ray in it. */
export const torn = (s, x, y, size, half, bg, ray, o) => {
  const mid = y - size * 0.345;
  const rise = Math.tan((o.rise * Math.PI) / 180);
  const strip = (reach, t) => `M${x - reach} ${mid + reach * rise - t} L${x + reach} ${mid - reach * rise - t} L${x + reach} ${mid - reach * rise + t} L${x - reach} ${mid + reach * rise + t} Z`;
  const far = half + size * 0.55;
  return `${text(s, x, y, size, o)}<path d="${strip(half + size * 0.1, size * 0.058)}" fill="${bg}"/>
    <path d="M${x - far} ${mid + far * rise} L${x + half * 0.5} ${mid - half * 0.5 * rise - size * 0.032} L${x + far} ${mid - far * rise} L${x + half * 0.5} ${mid - half * 0.5 * rise + size * 0.032} Z" fill="${ray}"/>`;
};
export const feather = (bg, fg, a, name, size, half, rise, stretch = 100) => `<path d="M0 150 Q8 20 110 0 L140 0 L140 560 L0 560 Z" fill="${bg}"/><path d="M0 470 L140 420 L140 452 L0 502 Z" fill="${a}"/>
  <g transform="translate(${70 + size * 0.36} 232) rotate(-90)">${torn(name, 0, 0, size, half, bg, a, { fill: fg, weight: 900, stretch, rise })}</g>`;
/** Points of a five-pointed star. */
export const star = (cx, cy, r) => {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const q = i % 2 ? r * 0.382 : r;
    d += `${i ? 'L' : 'M'}${cx + Math.cos(a) * q} ${cy + Math.sin(a) * q} `;
  }
  return `${d}Z`;
};

// ------------------------------------------------------------------------------------------ the sheet

/** Everything the page needs to write Vietnamese in Archivo. */
export const FONTS = `
@font-face{font-family:A;src:url(${font('archivo-latin-standard-normal.woff2')}) format('woff2');font-weight:100 900;font-stretch:62% 125%;unicode-range:U+0000-00FF,U+2000-206F,U+2191,U+2193}
@font-face{font-family:A;src:url(${font('archivo-latin-ext-standard-normal.woff2')}) format('woff2');font-weight:100 900;font-stretch:62% 125%;unicode-range:U+0100-02BA,U+1E00-1E9F}
@font-face{font-family:A;src:url(${font('archivo-vietnamese-standard-normal.woff2')}) format('woff2');font-weight:100 900;font-stretch:62% 125%;unicode-range:U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB}`;

/** Lines that are longer than they may be get narrower, and a little lower. */
const SQUEEZE = `document.querySelectorAll('text[data-max]').forEach((t)=>{const k=t.dataset.max/t.getComputedTextLength();if(k<1){const x=t.getAttribute('x'),y=t.getAttribute('y');t.setAttribute('transform','translate('+x+' '+y+') scale('+k+' '+(k+(1-k)*0.45)+') translate(-'+x+' -'+y+')')}})`;

/** Draws finished cells `<svg …>` on a transparent page and saves it. `script` runs in the page once the font is there. */
export async function render(width, height, body, file, script = '') {
  const html = `<!doctype html><meta charset="utf-8"><style>${FONTS}
html,body{margin:0;background:transparent;width:${width}px;height:${height}px;overflow:hidden}svg,canvas{position:absolute;overflow:hidden}text{font-family:A,sans-serif;font-kerning:normal}
</style><body>${body}<script>document.fonts.ready.then(async()=>{await Promise.all(['700 40px A','900 40px A'].map(f=>document.fonts.load(f,'XUẤT PHÁT ĐÍCH XÉ MÂY CLOUDBREAK')));${SQUEEZE};${script};window.done=true})</script></body>`;
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('pageerror', (e) => console.log('page error', e.message));
    await page.setContent(html, { waitUntil: 'load' });
    await page.waitForFunction('window.done === true', null, { timeout: 20000 });
    await page.waitForTimeout(200);
    await page.screenshot({ path: file, omitBackground: true });
  } finally {
    await browser.close();
  }
}

export const svg = (x, y, w, h, body, view = `0 0 ${w} ${h}`) => `<svg style="left:${x}px;top:${y}px" width="${w}" height="${h}" viewBox="${view}" preserveAspectRatio="none">${body}</svg>`;

/** Signs are drawn a little smaller here than on the common sheet, so that four fit side by side on 1024 pixels. */
const SIGN = 0.78;

/** The sheet of one place. Collect the pictures with `add`, `signs` and `stones`; `save` packs, draws, weathers and stores them. */
export class Sheet {
  constructor(place, width = 1024, height = 1024) {
    Object.assign(this, { place, width, height });
    this.items = [];
  }

  /**
   * A picture of w x h pixels. The sheet has about 180 pixels per metre on signs and 60 on banners.
   * `age`: how hard the weather has hit it, 0 new, 0.5 a road sign, 1 an old stone.
   */
  add(name, w, h, body, { view, age } = {}) {
    if (this.items.some((i) => i.name === name)) throw new Error(`two pictures are called ${name}`);
    this.items.push({ name, w, h, body, view, age });
    return this;
  }

  /** Road signs and plates by their number in QCVN 41. */
  signs(...names) {
    for (const name of names) {
      const [w, h, body, view = `0 0 ${w} ${h}`] = draw(name);
      this.add(name, Math.round(w * SIGN), Math.round(h * SIGN), body, { view, age: 0.5 });
    }
    return this;
  }

  /**
   * Kilometre stones `from`..`to` with the road number. towns = [[name, kilometre where it lies], …]: each stone shows the
   * next one that lies ahead; back = the town on the other side, drawn once as `km_back`.
   */
  stones({ road, towns, back, from, to }) {
    const step = to >= from ? 1 : -1;
    for (let km = from; km !== to + step; km += step) {
      const [name, at] = towns.find(([, k]) => (k - km) * step > 0) ?? towns[towns.length - 1];
      this.add(`km${km}`, 160, 290, stone(km, name, Math.abs(at - km), road), { age: 0.95 });
    }
    if (back) this.add('km_back', 160, 290, stone(from, back[0], Math.abs(back[1] - from), road), { age: 0.95 });
    return this;
  }

  /** Largest pictures first, each into the corner where it wastes least: the free ground is a list of overlapping rectangles. */
  pack() {
    let error;
    for (const size of [(i) => Math.max(i.w, i.h) + i.h / 1e4, (i) => i.w * i.h, (i) => i.h + i.w / 1e4, (i) => i.w + i.h / 1e4]) {
      try {
        return this.layOut([...this.items].sort((a, b) => size(b) - size(a)));
      } catch (e) {
        error = e;
      }
    }
    throw error;
  }

  layOut(items) {
    const cells = {};
    let free = [[0, 0, this.width, this.height]];
    for (const { name, w, h } of items) {
      const room = free.filter(([, , fw, fh]) => fw >= w && fh >= h).sort((a, b) => Math.min(a[2] - w, a[3] - h) - Math.min(b[2] - w, b[3] - h) || a[1] - b[1])[0];
      if (!room) throw new Error(`${name} does not fit on a sheet of ${this.width} x ${this.height}: make it larger or draw less`);
      const [x, y] = room;
      cells[name] = [x, y, w, h];
      free = free.flatMap((f) => {
        const [fx, fy, fw, fh] = f;
        if (x >= fx + fw || x + w <= fx || y >= fy + fh || y + h <= fy) return [f];
        return [[fx, fy, x - fx, fh], [x + w, fy, fx + fw - x - w, fh], [fx, fy, fw, y - fy], [fx, y + h, fw, fy + fh - y - h]].filter((r) => r[2] > 8 && r[3] > 8);
      });
      free = free.filter((a, i) => !free.some((b, k) => k !== i && a[0] >= b[0] && a[1] >= b[1] && a[0] + a[2] <= b[0] + b[2] && a[1] + a[3] <= b[1] + b[3] && (k < i || a.some((v, n) => v !== b[n]))));
    }
    return cells;
  }

  /** Writes public/textures/<place>/prints.{webp,json}; `preview` = a PNG to look at. */
  async save(preview = process.argv[2]) {
    const { place, width, height } = this;
    const cells = this.pack();
    const out = join(root, 'public/textures', place);
    mkdirSync(out, { recursive: true });
    const temp = mkdtempSync(join(tmpdir(), 'prints-'));
    try {
      await render(width, height, this.items.map((i) => svg(cells[i.name][0], cells[i.name][1], i.w, i.h, i.body, i.view)).join(''), join(temp, 'sheet.png'));
      const ages = Object.fromEntries(this.items.filter((i) => i.age !== undefined).map((i) => [i.name, i.age]));
      writeFileSync(join(temp, 'sheet.json'), JSON.stringify({ width, height, cells, ages }));
      const run = spawnSync('uv', ['run', '--with', 'numpy', '--with', 'scipy', '--with', 'pillow', 'python', join(here, 'prints.py'), join(temp, 'sheet.png'), '--cells', join(temp, 'sheet.json'), '--out', join(out, 'prints.webp'), ...(preview ? ['--preview', preview] : [])], { stdio: 'inherit' });
      if (run.status !== 0) throw new Error('prints.py failed');
      writeFileSync(join(out, 'prints.json'), JSON.stringify({ width, height, cells }));
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
    const used = Object.values(cells).reduce((a, [, , w, h]) => a + w * h, 0) / (width * height);
    console.log(`${place}: ${this.items.length} pictures, ${(used * 100).toFixed(0)} % of ${width} x ${height}`);
  }
}
