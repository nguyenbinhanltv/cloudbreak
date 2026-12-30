/**
 * Renders scenes through the real AudioManager in headless Chrome, faster than real time, and judges them.
 *   DEV_URL=http://127.0.0.1:5317 tools/heavy.sh node tools/audio-render.mjs [scene...] --out <dir> [--volumes '{"engine":0}'] [--suffix _x]
 *        [--engine v10] [--rate 44100] [--fmax 10000] [--log] [--no-picture] [--balance] [--load] [--base <address instead of DEV_URL>]
 * Scenes come from tests/audio/scenarios.ts; `race` (Hải Vân) and `race:<track>` are the real game without its picture
 * (tests/audio/rehearsal.ts): intro, a whole race on the autopilot, finish, results, back to the menu.
 * Writes <scene>.wav and <scene>.png, prints loudness, peak, sharp edges and render cost. --balance prints the loudness
 * of every group on its own over time instead. --load also measures the steady cost of the audio thread.
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { findClicks, formatMeasure, loudness, measure, mixDown, report, writeWav } from './audio-analyze.mjs';
import { devUrl } from './dev-url.mjs';

const args = process.argv.slice(2);
const scenes = [];
const o = { out: '.', suffix: '', base: '' };
while (args.length) {
  const a = args.shift();
  if (['--log', '--no-picture', '--balance', '--load'].includes(a)) o[a.slice(2)] = true;
  else if (a.startsWith('--')) o[a.slice(2)] = args.shift();
  else scenes.push(a);
}
o.base ||= devUrl();
// Without the live-reload client nobody else's edit can restart the page in the middle of a render.
const QUIET_CLIENT = `const nothing = () => {};
export const createHotContext = () => new Proxy({ data: {} }, { get: (o, k) => (k in o ? o[k] : nothing) });
export const updateStyle = nothing, removeStyle = nothing, injectQuery = (url) => url;
export class ErrorOverlay {}`;

mkdirSync(o.out, { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});
let problems = 0;

async function open(path, ready) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  await page.route('**/favicon.ico', (r) => r.fulfill({ status: 204, body: '' }));
  await page.route('**/@vite/client', (r) => r.fulfill({ contentType: 'text/javascript', body: QUIET_CLIENT }));
  page.on('console', (m) => { if (m.type() === 'error' || m.text().startsWith('[audio]')) { problems++; console.log(`[console.${m.type()}]`, m.text().slice(0, 800)); } });
  page.on('pageerror', (e) => { problems++; console.log('[pageerror]', String(e.stack ?? e).slice(0, 1200)); });
  await page.goto(o.base + path, { waitUntil: 'load' });
  await page.waitForFunction(ready, null, { timeout: 60000 });
  return page;
}

/** Longest time one render may take, in ms. A race takes about 15 s on a free machine. */
const LIMIT = 180000;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** page.evaluate() itself waits for ever, and with it one of the shared slots. */
async function within(work, page, what) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(reject, LIMIT); });
  try {
    return await Promise.race([work, late]);
  } catch (error) {
    if (error) throw error;
    const stand = await Promise.race([page.evaluate(() => window.stand), pause(2000)]).catch(() => null);
    throw new Error(`${what}: nothing after ${LIMIT / 1000} s, it stood at: ${stand ?? 'the page does not answer'}`);
  } finally {
    clearTimeout(timer);
  }
}

let bench = null;
async function render(scene, volumes) {
  bench ??= await open('/dev/audio.html', 'window.ready === true');
  const options = { volumes, engine: o.engine, rate: o.rate ? Number(o.rate) : undefined, seconds: o.seconds ? Number(o.seconds) : undefined };
  const r = await within(bench.evaluate(([name, opt]) => window.renderScene(name, opt), [scene, options]), bench, scene);
  const channels = [r.left, r.right].map((s) => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); });
  return { ...r, channels };
}

const GROUPS = [['all', {}], ['engine', { effects: 0, ambience: 0 }], ['effects', { engine: 0, ambience: 0 }], ['ambience', { engine: 0, effects: 0 }]];
async function balance(scene) {
  let head = '';
  const lines = [];
  for (const [name, volumes] of GROUPS) {
    const { channels, rate } = await render(scene, volumes);
    const { momentary } = loudness(channels, rate);
    const every = Math.max(5, Math.round(momentary.length / 24));
    const cells = [];
    for (let i = 0; i < momentary.length; i += every) cells.push(momentary[i]);
    head ||= `${scene}: momentary LUFS\n${'seconds'.padEnd(10)}${cells.map((_, i) => (0.2 + (i * every) / 10).toFixed(1).padStart(6)).join('')}`;
    lines.push(`${name.padEnd(10)}${cells.map((v) => (v < -69 ? '   .  ' : v.toFixed(0).padStart(6))).join('')}`);
  }
  console.log([head, ...lines].join('\n'));
}

try {
  for (const scene of scenes) {
    if (o.balance) { await balance(scene); continue; }
    const r = await render(scene, o.volumes ? JSON.parse(o.volumes) : {});
    const { channels } = r;
    const m = measure(channels, r.rate);
    const lines = [`${(scene + o.suffix).padEnd(14)} ${formatMeasure(m)}`, `    render ${(r.ms / m.seconds / 10).toFixed(1)} % of real time including the script`];
    if (r.events) lines.push(...r.events.map((e) => `      ${e}`));
    const clicks = findClicks(mixDown(channels), r.rate).slice(0, 4);
    if (clicks.length) lines.push(`    sharpest edges ${clicks.map((c) => `${c.t.toFixed(3)} s x${c.ratio.toFixed(0)} (${c.size.toFixed(3)})`).join(', ')}`);
    if (m.bad || m.peakDb > -0.5) { problems++; lines.push('    PROBLEM: bad samples or clipping'); }
    console.log(lines.join('\n'));
    writeWav(join(o.out, `${scene.replace(':', '-')}${o.suffix}.wav`), channels, r.rate);
    if (!o['no-picture']) report(join(o.out, `${scene.replace(':', '-')}${o.suffix}.png`), channels, r.rate, { title: `${scene}${o.suffix}`, fmax: Number(o.fmax ?? 10000), log: o.log, range: Number(o.range ?? 80), top: Number(o.top ?? -20), from: o.from ? Number(o.from) : undefined, to: o.to ? Number(o.to) : undefined });
  }
  if (o.load) {
    bench ??= await open('/dev/audio.html', 'window.ready === true');
    for (const [name, at] of [['pull', 6], ['lap', 16], ['grid', 6], ['drift', 2], ['forest', 3], ['menu', 1], ['crowded', 8]]) {
      const runs = [];
      for (let i = 0; i < 3; i++) runs.push(await within(bench.evaluate(([n, t]) => window.measureLoad(n, t), [name, at]), bench, `load ${name}`));
      console.log(`load ${name.padEnd(8)} best ${Math.min(...runs).toFixed(2)} % of one core, all ${runs.map((v) => v.toFixed(2)).join(' ')}`);
    }
  }
} finally {
  await browser.close();
}
process.exit(problems ? 2 : 0);
