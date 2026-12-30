/**
 * Plays the sound in real time in headless Chrome under the normal autoplay rules, with real clicks, and checks the
 * things an offline render cannot show: unlocking, pausing, hidden pages, missing browser features, running cost.
 *   DEV_URL=http://127.0.0.1:5317 tools/heavy.sh node tools/audio-live.mjs [--dist <folder of a build of dev/audio.html, instead of DEV_URL>]
 */
import { chromium } from 'playwright-core';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { devUrl } from './dev-url.mjs';

const args = process.argv.slice(2);
const o = { base: '' };
while (args.length) o[args.shift().slice(2)] = args.shift();
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
// A finished build is served from its folder like on any static host. Only while this script runs.
let host = null;
if (o.dist) {
  host = createServer(async (request, response) => {
    const path = normalize(new URL(request.url, 'http://x').pathname);
    try {
      const body = await readFile(join(o.dist, path));
      response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => host.listen(0, '127.0.0.1', resolve));
  o.base = `http://127.0.0.1:${host.address().port}`;
}
o.base ||= devUrl();
const QUIET_CLIENT = `const nothing = () => {};
export const createHotContext = () => new Proxy({ data: {} }, { get: (o, k) => (k in o ? o[k] : nothing) });
export const updateStyle = nothing, removeStyle = nothing, injectQuery = (url) => url;
export class ErrorOverlay {}`;

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=document-user-activation-required', '--mute-audio'] });
let failures = 0;
const check = (ok, text) => { if (!ok) failures++; console.log(`${ok ? 'ok  ' : 'FAIL'}  ${text}`); };
const dB = (v) => (v > 1e-6 ? `${(20 * Math.log10(v)).toFixed(1)} dBFS` : 'digital silence');

async function open(init, untouched = false) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
  page.problems = [];
  page.notes = [];
  page.on('console', (m) => (m.type() === 'error' ? page.problems : page.notes).push(m.text()));
  page.on('pageerror', (e) => page.problems.push(String(e.stack ?? e)));
  if (init) await page.addInitScript(init);
  await page.route('**/favicon.ico', (r) => r.fulfill({ status: 204, body: '' }));
  await page.route('**/@vite/client', (r) => r.fulfill({ contentType: 'text/javascript', body: QUIET_CLIENT }));
  await page.goto(`${o.base}/dev/audio.html`, { waitUntil: 'load' });
  if (untouched) return page;
  await page.waitForFunction('window.ready === true', null, { timeout: 30000 });
  return page;
}
const press = (page, name) => page.getByRole('button', { name, exact: true }).click();
const state = (page) => page.evaluate(() => window.bench.audio?.ctx?.state ?? 'none');
/** Loudest sample at the output during `ms`. */
const peak = (page, ms) => page.evaluate(async (time) => {
  const { analyser } = window.bench.audio;
  const wave = new Float32Array(analyser.fftSize);
  let top = 0;
  for (const end = performance.now() + time; performance.now() < end;) {
    await new Promise((resolve) => setTimeout(resolve, 30));
    analyser.getFloatTimeDomainData(wave);
    for (const v of wave) top = Math.max(top, Math.abs(v));
  }
  return top;
}, ms);
const quiet = (page) => check(page.problems.length === 0, `no errors on the page${page.problems.length ? `: ${page.problems.join(' | ').slice(0, 600)}` : ''}`);

/** Every call that playwright makes into a page counts as a gesture, so this page runs its test by itself. */
async function untouched() {
  console.log('--- sound asked for before the visitor has touched anything');
  const page = await open(() => {
    const timer = setInterval(async () => {
      if (!window.ready) return;
      clearInterval(timer);
      const audio = new window.bench.AudioManager();
      await audio.unlock();
      await audio.bank.loaded;
      audio.startRace(3);
      for (let i = 0; i < 50; i++) { audio.ui('move'); audio.onEvent('countdown', { value: 3 }); }
      const result = { state: audio.ctx.state, waiting: audio.bank.playing.size };
      window.probe = audio;
      console.log(`probe ${JSON.stringify(result)}`);
    }, 50);
  }, true);
  while (!page.notes.some((n) => n.startsWith('probe'))) await page.waitForTimeout(50);
  const { state: before, waiting } = JSON.parse(page.notes.find((n) => n.startsWith('probe')).slice(6));
  check(before === 'suspended' && waiting === 0, `unlock() without a gesture: ${before}, ${waiting} sounds piled up`);
  await page.mouse.click(5, 5);
  await page.waitForTimeout(400);
  check((await page.evaluate(() => window.probe.ctx.state)) === 'running', 'the first click anywhere starts the sound');
  await page.evaluate(() => window.probe.dispose());
  await page.waitForTimeout(500);
  check((await page.evaluate(() => window.probe.ctx.state)) === 'closed', 'dispose() closes the context');
  quiet(page);
  await page.close();
}

async function normal() {
  console.log('--- normal browser');
  const page = await open();
  await press(page, 'race');
  await page.waitForFunction('window.bench.play !== null');
  check((await state(page)) === 'running', `after a click: ${await state(page)}`);
  const cost = await page.evaluate(async () => {
    const { audio } = window.bench;
    const update = audio.update.bind(audio);
    const times = [];
    audio.update = (...a) => { const t = performance.now(); update(...a); times.push(performance.now() - t); };
    const stats = audio.ctx.playbackStats ?? audio.ctx.playoutStats;
    const load = [];
    audio.ctx.renderCapacity?.addEventListener('update', (e) => load.push(e.averageLoad));
    audio.ctx.renderCapacity?.start({ updateInterval: 1 });
    await new Promise((resolve) => setTimeout(resolve, 20000));
    delete audio.update;
    times.sort((a, b) => a - b);
    return {
      calls: times.length, mean: times.reduce((a, b) => a + b, 0) / times.length, worst: times.at(-1), load,
      underrun: stats?.underrunDuration ?? stats?.fallbackFramesDuration ?? null, latency: audio.ctx.baseLatency + (audio.ctx.outputLatency || 0), rate: audio.ctx.sampleRate,
    };
  });
  const level = await peak(page, 1000);
  check(level > 0.05, `racing: peak ${dB(level)}`);
  check(cost.mean < 0.2, `update(): ${(cost.mean * 1000).toFixed(0)} microseconds on average, ${cost.worst.toFixed(2)} ms at worst, ${cost.calls} calls`);
  console.log(`      ${cost.rate} Hz, latency ${(cost.latency * 1000).toFixed(0)} ms, gaps in the output ${cost.underrun === null ? 'unknown' : `${cost.underrun} s`}, audio thread ${cost.load.length ? `${(100 * cost.load.reduce((a, b) => a + b, 0) / cost.load.length).toFixed(1)} %` : 'not reported by this browser'}`);

  await page.evaluate(() => { window.bench.play.frame.paused = true; });
  await page.waitForTimeout(700);
  const paused = await peak(page, 600);
  check(paused < 1e-5, `paused: ${dB(paused)}`);
  await page.evaluate(() => { window.bench.play.frame.paused = false; });
  await page.waitForTimeout(500);
  check((await peak(page, 500)) > 0.03, 'sound returns after the pause');

  const hide = (hidden) => page.evaluate((v) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => v });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await hide(true);
  await page.waitForTimeout(500);
  check((await state(page)) === 'suspended', `hidden page: ${await state(page)}`);
  await hide(false);
  await page.waitForTimeout(900);
  check((await state(page)) === 'running' && (await peak(page, 500)) > 0.03, `page visible again: ${await state(page)}`);

  // A loop that stops without telling anybody must not leave an engine droning.
  await page.evaluate(() => { const { play } = window.bench; play.step = () => {}; });
  await page.waitForTimeout(1600);
  const frozen = await peak(page, 500);
  check(frozen < 1e-3, `frames stopped coming: ${dB(frozen)}`);
  await press(page, 'stop');
  await page.waitForTimeout(1500);
  const stopped = await peak(page, 500);
  check(stopped < 1e-5, `stopped: ${dB(stopped)}`);

  // Twenty restarts in a row must not leave processors behind.
  const restarts = await page.evaluate(async () => {
    const { audio } = window.bench;
    for (let i = 0; i < 20; i++) { audio.startRace(7); await new Promise((resolve) => setTimeout(resolve, 40)); }
    audio.stopRace();
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return audio.ctx.state;
  });
  check(restarts === 'running', 'twenty quick restarts');
  await press(page, 'uiSelect');
  check((await peak(page, 300)) > 0.005, 'interface sound after everything stopped');
  check(!page.notes.some((n) => n.startsWith('[audio]')), `nothing was left out${page.notes.filter((n) => n.startsWith('[audio]')).map((n) => `: ${n.slice(0, 200)}`).join('')}`);
  quiet(page);
  await page.close();
}

async function late() {
  console.log('--- worklet script arrives only at the second attempt');
  const page = await open(() => {
    const add = AudioWorklet.prototype.addModule;
    let asked = 0;
    AudioWorklet.prototype.addModule = function (url) { return add.call(this, asked++ ? url : '/not-there.js'); };
  });
  await page.evaluate(() => window.bench.begin().then(() => window.bench.audio.setVolumes({ master: 0.8, engine: 0.8, effects: 0, ambience: 0 })));
  await press(page, 'lap');
  await page.waitForFunction('window.bench.play !== null');
  await page.waitForTimeout(3000);
  const level = await peak(page, 600);
  check(level > 0.03, `the engine joins the race: peak ${dB(level)}`);
  await page.close();
}

async function without(title, init, audible) {
  console.log(`--- ${title}`);
  const page = await open(init);
  await press(page, 'race');
  await page.waitForFunction('window.bench.play !== null');
  await page.waitForTimeout(1200);
  await page.evaluate(() => { const { audio } = window.bench; audio.onEvent('countdown', { value: 3 }); audio.ui('select'); });
  if (audible) {
    const level = await peak(page, 600);
    check(level > 0.01, `signals and hits still play: peak ${dB(level)}`);
  }
  await page.waitForTimeout(500);
  await press(page, 'stop');
  quiet(page);
  console.log(`      notes: ${page.notes.filter((n) => n.startsWith('[audio]')).join(' | ').slice(0, 300) || 'none'}`);
  await page.close();
}

/** Real processors that throw in the middle of a race, on the real audio thread. */
async function faults() {
  console.log('--- synths that stop after an error');
  for (const [name, times, volumes] of [['vn-engine', 1, { effects: 0, ambience: 0 }], ['vn-engine', 2, { effects: 0, ambience: 0 }], ['vn-road', 1, { engine: 0, ambience: 0 }], ['vn-ambience', 1, { engine: 0, effects: 0 }], ['vn-master', 1, {}], ['vn-master', 9, {}]]) {
    const page = await open(`(() => {
      const prelude = \`let left = ${times}; const real = registerProcessor;
        globalThis.registerProcessor = (name, made) => real(name, name !== '${name}' ? made : class extends made {
          process(...all) { if (left > 0 && currentTime > 3) { left--; throw new Error('made up'); } return super.process(...all); }
        });\`;
      const add = AudioWorklet.prototype.addModule;
      const ready = new WeakSet();
      AudioWorklet.prototype.addModule = async function (url) {
        if (!ready.has(this)) { ready.add(this); await add.call(this, URL.createObjectURL(new Blob([prelude], { type: 'text/javascript' }))); }
        return add.call(this, url);
      };
    })()`);
    await press(page, 'lap');
    await page.waitForFunction('window.bench.play !== null');
    await page.evaluate((v) => window.bench.audio.setVolumes({ master: 0.8, engine: 0.8, effects: 0.8, ambience: 0.8, ...v }), volumes);
    /** Level in dB of the 0.7 s that end at this moment of the audio clock. */
    const level = (until) => page.evaluate(async (end) => {
      const { audio } = window.bench;
      const wave = new Float32Array(audio.analyser.fftSize);
      let sum = 0, n = 0;
      while (audio.ctx.currentTime < end) {
        await new Promise((resolve) => setTimeout(resolve, 40));
        if (audio.ctx.currentTime < end - 0.7) continue;
        audio.analyser.getFloatTimeDomainData(wave);
        for (const v of wave) sum += v * v;
        n += wave.length;
      }
      return 10 * Math.log10(sum / n + 1e-14);
    }, until);
    const before = await level(2.95);
    const after = await level(4.2);
    check(after > before - 8, `${name} throws ${times === 1 ? 'once' : `${times} times`}: ${before.toFixed(1)} dB before, ${after.toFixed(1)} dB half a second later`);
    check(page.notes.some((n) => n.includes(`${name} stopped`)), 'the fault really happened');
    quiet(page);
    await page.close();
  }
}

try {
  await untouched();
  await faults();
  await late();
  await normal();
  await without('no Web Audio at all', () => { delete window.AudioContext; delete window.webkitAudioContext; }, false);
  await without('no AudioWorklet', () => { delete BaseAudioContext.prototype.audioWorklet; }, true);
  await without('worklet script cannot be loaded', () => { AudioWorklet.prototype.addModule = () => Promise.reject(new Error('blocked')); }, true);
  await without('no workers', () => { delete window.Worker; }, true);
} finally {
  await browser.close();
  host?.close();
}
console.log(failures ? `${failures} checks failed` : 'all checks passed');
process.exit(failures ? 2 : 0);
