/**
 * What a frame of the running game costs, along a whole track, split by system.
 *   DEV_URL=http://127.0.0.1:5317 tools/heavy.sh node tools/frame-cost.mjs <out.json> --track haivan
 *       [--quality low] [--step 100] [--kmh 0] [--opponents 3] [--weather id] [--size 1280x720] [--dpr 1]
 *       [--pics dir --at "-28,400,900"]     pictures from the same page load, with the interface hidden
 *       [--memory]                          also what the textures and buffers on the graphics card weigh
 *       [--drive]                           no stations: the computer drives a whole race and every twelfth frame is counted
 * At every station the four cars stand packed as on the grid, seen by the camera of the game. One table goes to the console,
 * everything (each mesh of each station) to the file. `tools/frame-cost.mjs --table a.json b.json …` prints the tables again.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { devUrl } from './dev-url.mjs';

const SYSTEMS = ['cars', 'road', 'terrain', 'plants', 'rocks', 'buildings', 'crops', 'water', 'sky', 'effects', 'other', 'shadow', 'post'];
const args = process.argv.slice(2);
if (args[0] === '--table') {
  for (const file of args.slice(1)) table(JSON.parse(readFileSync(file, 'utf8')), basename(file));
  process.exit(0);
}
const out = args.shift();
const opt = { track: 'haivan', quality: 'low', step: '100', kmh: '0', opponents: '3', weather: '', size: '1280x720', dpr: '1', pics: '', at: '', memory: false, drive: false, limit: '240000', budget: '300,150' };
while (args.length) {
  const a = args.shift().slice(2);
  opt[a] = a === 'memory' || a === 'drive' ? true : args.shift();
}

function table(result, title) {
  const { stations, track, quality } = result;
  const k = (n) => (n / 1000).toFixed(0);
  const used = SYSTEMS.filter((s) => stations.some((r) => r.systems[s]));
  console.log(`\n${title}: ${track} on ${quality}, thousand triangles / draw calls`);
  console.log(['s'.padStart(6), 'all'.padStart(9), ...used.map((s) => s.slice(0, 9).padStart(9))].join(' '));
  const cell = (c) => (c ? `${k(c[1])}/${c[0]}` : '-').padStart(9);
  for (const r of stations) console.log([String(Math.round(r.s)).padStart(6), cell([r.calls, r.triangles]), ...used.map((s) => cell(r.systems[s]))].join(' '));
  const top = (key) => stations.reduce((a, b) => (b[key] > a[key] ? b : a));
  const [t, c] = [top('triangles'), top('calls')];
  const over = stations.filter((r) => r.triangles > 300000 || r.calls > 150).length;
  console.log(`most triangles ${k(t.triangles)}k at s ${Math.round(t.s)}, most calls ${c.calls} at s ${Math.round(c.s)}; over 300k/150: ${over} of ${stations.length}`);
  if (result.memory) {
    const { textures, targets, buffers, list } = result.memory;
    console.log(`memory: textures ${textures} MB, render targets ${targets} MB, buffers ${buffers} MB`);
    for (const x of list.slice(0, 24)) console.log(`   ${x}`);
  }
}

/** Runs before the page: writes down how large everything is that goes to the graphics card. */
function watchMemory() {
  const gl = WebGL2RenderingContext.prototype;
  const held = new Map();
  const bound = new Map();
  let unit = 0;
  const BYTES = {
    [0x8058]: 4, [0x8C43]: 4, [0x8C41]: 3, [0x1908]: 4, [0x1907]: 3, [0x8229]: 1, [0x822B]: 2, [0x8227]: 2, [0x881A]: 8, [0x8814]: 16, [0x822D]: 2, [0x822E]: 4, [0x822F]: 4, [0x8230]: 8,
    [0x8C3A]: 4, [0x8C3D]: 4, [0x81A6]: 4, [0x81A5]: 2, [0x8CAC]: 4, [0x88F0]: 4, [0x8D70]: 16, [0x8D7C]: 4, [0x8236]: 4, [0x8D76]: 8, [0x8059]: 4, [0x8D62]: 2, [0x8056]: 2,
  };
  // Compressed: blocks of 16 pixels in 16 bytes (ASTC 4x4, BC7, BC3, BC5, ETC2 with alpha) or in 8 (BC1, ETC2 without alpha).
  for (const f of [0x93b0, 0x93d0, 0x8e8c, 0x8e8d, 0x83f2, 0x83f3, 0x8c4e, 0x8c4f, 0x8dbd, 0x9278, 0x9279]) BYTES[f] = 1;
  for (const f of [0x83f0, 0x83f1, 0x8c4c, 0x8c4d, 0x9274, 0x9275, 0x9276, 0x9277]) BYTES[f] = 0.5;
  // A format this table does not know is weighed as 4 bytes a pixel, and says so in the list.
  const known = (f) => `0x${f.toString(16)}${f in BYTES ? '' : ' (weight guessed)'}`;
  const target = (t) => (t >= 0x8515 && t <= 0x851a ? 0x8513 : t);
  const now = (t) => bound.get(`${unit}|${target(t)}`);
  const wrap = (name, before) => {
    const old = gl[name];
    gl[name] = function (...a) { before.apply(this, a); return old.apply(this, a); };
  };
  const note = (t, bytes, text, levels = 1) => {
    const x = now(t);
    if (!x) return;
    const full = levels > 1 ? bytes * 4 / 3 : bytes;
    const faces = target(t) === 0x8513 ? 6 : 1;
    held.set(x, { bytes: full * faces, text: `${text}${levels > 1 ? ' mips' : ''}${faces > 1 ? ' cube' : ''}`, kind: 'texture' });
  };
  wrap('activeTexture', (u) => { unit = u; });
  wrap('bindTexture', (t, x) => { bound.set(`${unit}|${t}`, x); });
  wrap('texStorage2D', (t, n, f, w, h) => note(t, w * h * (BYTES[f] ?? 4), `${w}x${h} ${known(f)}`, n));
  wrap('texStorage3D', (t, n, f, w, h, d) => note(t, w * h * d * (BYTES[f] ?? 4), `${w}x${h}x${d} ${known(f)}`, n));
  wrap('texImage2D', function (t, level, f, w, h) {
    if (level !== 0) return;
    if (typeof w === 'number' && typeof h === 'number' && arguments.length > 6) note(t, w * h * (BYTES[f] ?? 4), `${w}x${h} 0x${f.toString(16)}`);
    else if (arguments.length === 6) note(t, arguments[5].width * arguments[5].height * (BYTES[f] ?? 4), `${arguments[5].width}x${arguments[5].height}`);
  });
  wrap('texImage3D', (t, level, f, w, h, d) => level === 0 && note(t, w * h * d * (BYTES[f] ?? 4), `${w}x${h}x${d} 0x${f.toString(16)}`));
  wrap('compressedTexImage2D', (t, level, f, w, h, b, data) => level === 0 && note(t, data?.byteLength ?? 0, `${w}x${h} compressed`));
  wrap('generateMipmap', (t) => { const x = held.get(now(t)); if (x && !x.text.includes('mips')) { x.bytes *= 4 / 3; x.text += ' mips'; } });
  wrap('deleteTexture', (x) => held.delete(x));
  let buffer = null;
  const buffers = new Map();
  wrap('bindBuffer', (t, x) => { if (t !== 0x8893) buffers.set('a', x); else buffers.set('i', x); buffer = x; });
  wrap('bufferData', (t, d) => { if (buffer) held.set(buffer, { bytes: typeof d === 'number' ? d : d?.byteLength ?? 0, text: '', kind: 'buffer' }); });
  wrap('deleteBuffer', (x) => held.delete(x));
  let rb = null;
  wrap('bindRenderbuffer', (t, x) => { rb = x; });
  wrap('renderbufferStorage', (t, f, w, h) => rb && held.set(rb, { bytes: w * h * (BYTES[f] ?? 4), text: `${w}x${h} renderbuffer`, kind: 'target' }));
  wrap('renderbufferStorageMultisample', (t, n, f, w, h) => rb && held.set(rb, { bytes: Math.max(1, n) * w * h * (BYTES[f] ?? 4), text: `${w}x${h} renderbuffer x${n}`, kind: 'target' }));
  wrap('deleteRenderbuffer', (x) => held.delete(x));
  wrap('framebufferTexture2D', (t, a, b, x) => { const h = held.get(x); if (h && h.kind === 'texture') h.kind = 'target'; });
  window.gpuHeld = held;
}

/** Runs in the page: hooks the renderer, so that every draw call is booked on the thing it draws. */
function install() {
  const v = window.vetnang;
  const { game } = v;
  const { gl } = game.renderer;
  const rows = new Map();
  const { info } = gl;
  const draw = gl.renderBufferDirect;
  let on = false;
  const systemOf = new Map();
  const NAMES = [[/^road/i, 'road'], [/^terrain$/i, 'terrain'], [/^vegetation/i, 'plants'], [/^rocks/i, 'rocks'], [/^landmarks/i, 'buildings'], [/terrace|crop|field|bund|rice/i, 'crops'],
    [/water|sea$|ocean|river|stream|brook/i, 'water'], [/sky|dome|cloud|star|moon/i, 'sky'], [/^effects/i, 'effects']];
  const find = (object) => {
    let top = object;
    const session = game.session;
    while (top.parent && top.parent !== session.scene) top = top.parent;
    if (top.parent !== session.scene) return ['post', object.name || 'quad'];
    for (const b of session.bodies.values()) if (b.model.root === top) return ['cars', object.name || object.material?.name || 'car'];
    const label = top.name || top.constructor.name;
    for (const [test, name] of NAMES) if (test.test(label)) return [name, `${label}|${object.name}`];
    return ['other', `${label}|${object.name}`];
  };
  // What an object draws by itself right after three.js has drawn it (StaticBatches.ts) belongs to it as well.
  let last = null;
  const settle = (c, t) => {
    if (last && t > last.t) { last.row[0] += c - last.c; last.row[1] += t - last.t; }
    last = null;
  };
  gl.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    if (!on) return draw.call(this, camera, scene, geometry, material, object, group);
    const [c, t] = [info.render.calls, info.render.triangles];
    settle(c, t);
    draw.call(this, camera, scene, geometry, material, object, group);
    let who = systemOf.get(object);
    if (!who) systemOf.set(object, (who = find(object)));
    const shadow = camera.isOrthographicCamera && scene === null;
    const system = who[0] === 'post' ? 'post' : shadow ? 'shadow' : who[0];
    const key = `${system}|${shadow ? `${who[0]} ` : ''}${who[1]}|${material.name || material.type}`;
    const row = rows.get(key) ?? [0, 0];
    row[0] += info.render.calls - c;
    row[1] += info.render.triangles - t;
    rows.set(key, row);
    last = { row, c: info.render.calls, t: info.render.triangles };
  };
  v.count = () => {
    rows.clear();
    on = true;
    game.loop.advance(1 / 60);
    on = false;
    settle(info.render.calls, info.render.triangles);
    const systems = {};
    const meshes = {};
    for (const [key, [c, t]] of rows) {
      const name = key.slice(0, key.indexOf('|'));
      (systems[name] ??= [0, 0])[0] += c;
      systems[name][1] += t;
      meshes[key] = [c, t];
    }
    return { calls: info.render.calls, triangles: info.render.triangles, systems, meshes, s: game.session.race.player.telemetry.s };
  };
  /** The four cars packed as on the grid, the player last. */
  v.pack = (s, kmh) => {
    const { race, chase } = game.session;
    const rivals = race.entries.filter((e) => e.ai);
    race.entries.forEach((e) => {
      const slot = e.ai ? rivals.indexOf(e) : rivals.length;
      e.vehicle.reset(s + (rivals.length - slot) * 7.5, slot % 2 ? 2.9 : -2.9, kmh / 3.6);
      e.vehicle.interpolate(1);
      e.finishTime = null;
    });
    race.phase = 'racing';
    chase.snap();
    game.loop.advance(1 / 60);
  };
  v.weights = () => {
    const sum = { texture: 0, target: 0, buffer: 0 };
    const { properties } = gl;
    const names = new Map();
    const seen = new Set();
    const look = (value, label) => {
      if (value?.isTexture) { const x = properties.get(value).__webglTexture; if (x && !names.has(x)) names.set(x, `${value.name || value.source?.data?.currentSrc?.split('/').slice(-2).join('/') || label}`); }
    };
    game.session.scene.traverse((o) => {
      for (const m of [].concat(o.material ?? [], o.customDepthMaterial ?? [])) {
        if (seen.has(m)) continue;
        seen.add(m);
        const label = `${o.name || o.parent?.name}`;
        for (const [k, x] of Object.entries(m)) look(x, `${label}.${k}`);
        const u = { ...m.uniforms, ...m.userData?.uniforms, ...properties.get(m).uniforms };
        for (const [k, x] of Object.entries(u ?? {})) for (const y of [].concat(x?.value ?? [])) look(y, `${label}.${k}`);
      }
    });
    const list = [];
    for (const [x, { bytes, text, kind }] of window.gpuHeld) {
      sum[kind] += bytes;
      if (kind !== 'buffer') list.push([bytes, `${(bytes / 1e6).toFixed(1)} MB  ${text}  ${kind === 'target' ? '[target] ' : ''}${names.get(x) ?? ''}`]);
    }
    list.sort((a, b) => b[0] - a[0]);
    const mb = (n) => Math.round(n / 1e5) / 10;
    return { textures: mb(sum.texture), targets: mb(sum.target), buffers: mb(sum.buffer), list: list.slice(0, 60).map((x) => x[1]), count: list.length, pixelRatio: game.renderer.pixelRatio };
  };
}

const { chromium } = await import('playwright-core');
const [width, height] = opt.size.split('x').map(Number);
setTimeout(() => { console.log(`[gave up] after ${opt.limit} ms`); process.exit(3); }, Number(opt.limit)).unref();
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});
let errors = 0;
try {
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: Number(opt.dpr) })).newPage();
  await page.route('**/favicon.ico', (r) => r.fulfill({ status: 204, body: '' }));
  // Somebody saving a file must not reload the page in the middle of the series.
  await page.route('**/@vite/client', (r) => r.fulfill({
    contentType: 'text/javascript',
    body: `const s=new Map(),n=()=>{};export const createHotContext=()=>new Proxy({data:{}},{get:(o,k)=>k in o?o[k]:n});
export const updateStyle=(i,c)=>{let e=s.get(i);if(!e){e=document.createElement('style');document.head.append(e);s.set(i,e)}e.textContent=c};
export const removeStyle=(i)=>{s.get(i)?.remove();s.delete(i)};export const injectQuery=(u)=>u;export class ErrorOverlay{}`,
  }));
  page.on('console', (m) => {
    if (m.type() === 'error') { errors++; console.log('[console.error]', m.text().slice(0, 900)); }
    else if (m.type() === 'warning') console.log('[warn]', m.text().slice(0, 300));
  });
  page.on('pageerror', (e) => { errors++; console.log('[pageerror]', String(e.stack ?? e).slice(0, 1200)); });
  await page.addInitScript((q) => localStorage.setItem('vetnang.save.v1', JSON.stringify({ settings: { quality: q } })), opt.quality);
  if (opt.memory) await page.addInitScript(`(${watchMemory.toString()})()`);
  const url = devUrl();
  const t0 = Date.now();
  await page.goto(`${url}/?debug`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction('document.documentElement.dataset.ready === "true"', null, { timeout: 60000 });
  const length = await page.evaluate(`(async () => {
    const v = window.vetnang;
    v.hold();
    await v.race({ trackId: ${JSON.stringify(opt.track)}, mode: 'quick', opponents: ${Number(opt.opponents)}${opt.weather ? `, weatherId: ${JSON.stringify(opt.weather)}` : ''} });
    document.getAnimations().forEach((a) => a.effect?.getTiming().iterations !== Infinity && a.finish());
    (${install.toString()})();
    return v.road().length;
  })()`);
  const loaded = (Date.now() - t0) / 1000;
  const result = { track: opt.track, quality: opt.quality, kmh: Number(opt.kmh), opponents: Number(opt.opponents), weather: opt.weather, loaded, stations: [] };
  // Before the counting, which ends near the finish: once over the line the game shows its own camera.
  if (opt.pics) {
    mkdirSync(opt.pics, { recursive: true });
    await page.addStyleTag({ content: '#ui{visibility:hidden!important}' });
    for (const s of opt.at.split(',').map(Number)) {
      await page.evaluate(`(() => { const v = window.vetnang; v.pack(${s}, ${Number(opt.kmh)}); for (let i = 0; i < 8; i++) v.game.loop.advance(1 / 60); })()`);
      await page.waitForTimeout(120);
      await page.evaluate('window.vetnang.game.loop.advance(0)');
      await page.screenshot({ path: `${opt.pics}/${opt.track}_${s < 0 ? `m${-s}` : String(s).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 88 });
    }
  }
  if (opt.drive) {
    result.stations = await page.evaluate(`(async () => {
      const v = window.vetnang, out = [];
      v.auto();
      const { race } = v.game.session;
      for (let i = 0; i < 9000 && race.player.telemetry.s < ${length} - 5; i++) {
        if (i % 12 === 0) { const c = v.count(); delete c.meshes; out.push(c); }
        else { const { session } = v.game; const { render } = session; session.render = () => undefined; v.game.loop.advance(1 / 60); session.render = render; delete session.render; }
        if (i % 300 === 0) await new Promise((r) => setTimeout(r, 0));
      }
      return out;
    })()`);
  } else {
    const list = [-28];
    for (let s = 0; s <= length - 15; s += Number(opt.step)) list.push(s);
    result.stations = await page.evaluate(`(async () => {
      const v = window.vetnang, out = [];
      for (const s of ${JSON.stringify(list)}) {
        v.pack(s, ${Number(opt.kmh)});
        const c = v.count();
        c.s = s;
        out.push(c);
        await new Promise((r) => setTimeout(r, 0));
      }
      return out;
    })()`);
  }
  if (opt.memory) result.memory = await page.evaluate('window.vetnang.weights()');
  result.seconds = (Date.now() - t0) / 1000;
  writeFileSync(out, JSON.stringify(result));
  table(result, basename(out));
  console.log(`loaded in ${loaded.toFixed(0)} s, all in ${result.seconds.toFixed(0)} s`);
} catch (error) {
  errors++;
  console.log('[failed]', String(error.message ?? error).slice(0, 700));
} finally {
  await browser.close();
}
process.exit(errors ? 2 : 0);
