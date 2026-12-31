/**
 * Shows the itch.io version, straight from its zip, in a copy of the page there: the same attributes of the frame, the
 * game on another site and in a folder, names that have to match to the letter, the same kinds of files packed.
 *
 *   npm run build:itch
 *   node tools/itch-frame.mjs                       serves it: http://localhost:5410
 *   tools/heavy.sh node tools/itch-frame.mjs --test <folder for pictures> [--mobile]
 *   tools/heavy.sh node tools/itch-frame.mjs --test <folder for pictures> --roads 0|1    one half of the roads, instead
 *   tools/heavy.sh node tools/itch-frame.mjs --test <folder for pictures> --strict       a browser that keeps nothing, instead
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { gzipSync } from 'node:zlib';

const args = process.argv.slice(2);
const test = args.includes('--test') ? args[args.indexOf('--test') + 1] : null;
const mobile = args.includes('--mobile');
const roads = args.includes('--roads') ? args[args.indexOf('--roads') + 1] : null;
const strict = args.includes('--strict');
const PORT = test ? (strict ? 5420 : roads ? 5416 + 2 * Number(roads) : mobile ? 5414 : 5412) : 5410;
const ZIP = join(import.meta.dirname, '../itch/cloudbreak-itch.zip');
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.txt': 'text/plain' };
/** What itch.io says it packs (https://itch.io/docs/creators/html5#compression). */
const PACKED = new Set(['.html', '.js', '.css', '.svg', '.wasm', '.wav', '.glb', '.json']);
// Two names of this computer, so that the browser takes them for two sites and treats the frame as a stranger's.
const [PAGE, GAME] = [`http://localhost:${PORT}`, `http://127.0.0.1:${PORT + 1}`];
const FOLDER = '/html/12345678/';
/** Copied from pages on itch.io on 2026-12-31. */
const FRAME = 'frameborder="0" allow="autoplay; fullscreen *; geolocation; microphone; camera; midi; monetization; xr-spatial-tracking; gamepad; gyroscope; accelerometer; xr; cross-origin-isolated; web-share" allowtransparency="true" allowfullscreen="true" scrolling="no"';

const folder = mkdtempSync(join(tmpdir(), 'itch-'));
process.on('exit', () => rmSync(folder, { recursive: true, force: true }));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0));
execFileSync('unzip', ['-q', ZIP, '-d', folder]);
const names = new Set(execFileSync('unzip', ['-Z1', ZIP], { encoding: 'utf8', maxBuffer: 1e7 }).split('\n').filter((name) => name && !name.endsWith('/')));
const served = { files: 0, bytes: 0, missing: [] };

const game = createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, GAME).pathname);
  const name = path.startsWith(FOLDER) ? path.slice(FOLDER.length) : '';
  if (!names.has(name)) {
    served.missing.push(path);
    response.writeHead(name === '' || name.endsWith('/') ? 403 : 404).end();
    return;
  }
  const kind = extname(name);
  const plain = readFileSync(join(folder, name));
  const packed = PACKED.has(kind);
  const body = packed ? gzipSync(plain, { level: 1 }) : plain;
  served.files++;
  served.bytes += body.length;
  response.writeHead(200, { 'content-type': TYPES[kind] ?? 'application/octet-stream', 'content-length': body.length, ...(packed && { 'content-encoding': 'gzip' }) }).end(body);
}).listen(PORT + 1, '127.0.0.1');

const size = mobile ? 'position:fixed;inset:0;width:100%;height:100%' : 'width:1280px;height:720px';
const frame = `<iframe id="game_drop" src="${GAME}${FOLDER}index.html?v=1${test ? '&debug' : ''}" ${FRAME} style="${size}"></iframe>`;
const page = `<!doctype html><meta name="viewport" content="width=device-width"><title>Page of itch.io, copied</title><body style="margin:0;height:2400px;background:#333"><button>Run game</button><div></div><script>document.querySelector('button').onclick = (event) => { event.target.remove(); document.querySelector('div').innerHTML = ${JSON.stringify(frame)}; }</script>`;
const around = createServer((_, response) => response.writeHead(200, { 'content-type': 'text/html' }).end(page)).listen(PORT, 'localhost');

if (!test) console.log(`The game on a page like that of itch.io: ${PAGE}`);
else {
  const giveUp = setTimeout(() => { console.log('[gave up]'); process.exit(3); }, 90_000);
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
  let failed = 0;
  const check = (what, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${more === '' ? '' : `  ${typeof more === 'string' ? more : JSON.stringify(more)}`}`); };
  const said = new Map();
  // The frame there forbids the new way to the clipboard, and the browser says so before the game takes the old one.
  const listen = (view) => {
    const note = (text) => said.set(text.slice(0, 300), (said.get(text.slice(0, 300)) ?? 0) + 1);
    view.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|Unrecognized feature|Allow attribute|Clipboard API has been blocked/.test(m.text()) && note(`[${m.type()}] ${m.text()}`));
    view.on('pageerror', (error) => note(`[pageerror] ${error.stack ?? error}`));
  };
  const open = async (view) => {
    await view.goto(PAGE);
    if (mobile) await view.tap('button'); else await view.click('button');
    const inside = await (await view.waitForSelector('#game_drop')).contentFrame();
    await inside.waitForFunction(() => document.documentElement.dataset.ready === 'true' || document.getElementById('splash')?.className === 'failed', null, { timeout: 40_000 });
    return inside;
  };
  try {
    const looks = { viewport: mobile ? { width: 844, height: 390 } : { width: 1280, height: 800 }, hasTouch: mobile, isMobile: mobile };
    const context = await browser.newContext(looks);
    const view = await context.newPage();
    listen(view);
    // Such a browser throws as soon as somebody asks.
    if (strict) await view.addInitScript(() => { if (self !== top) Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } }); });
    const shot = (name) => view.screenshot({ path: join(test, `itch-${mobile ? 'phone' : 'desk'}-${name}.png`) });
    let inside = await open(view);
    check('starts in the frame of another site', await inside.evaluate(() => document.documentElement.dataset.ready === 'true' && self !== top));
    console.log(`     menu: ${served.files} files, ${(served.bytes / 1e6).toFixed(1)} MB`);
    if (strict) {
      check('races where nothing may be kept', await inside.evaluate(async () => { const v = window.vetnang; await v.race({ mode: 'quick' }); v.auto(); v.step(6); return v.game.session.race.player.telemetry.speed > 10; }));
      throw 'done';
    }
    if (roads) {
      for (const [i, trackId] of (await inside.evaluate(() => window.vetnang.game.catalog.tracks.map((t) => t.id))).entries()) {
        if (i % 2 !== Number(roads)) continue;
        const kmh = await inside.evaluate(async ([track, n]) => {
          const v = window.vetnang;
          const cars = v.game.catalog.vehicles;
          await v.race({ trackId: track, mode: 'quick', vehicleId: cars[n % cars.length].id });
          v.auto(); v.step(8);
          return Math.round(v.game.session.race.player.telemetry.speed * 3.6);
        }, [trackId, i]);
        check(`${trackId} races`, kmh > 40, `${kmh} km/h, ${served.files} files so far, ${(served.bytes / 1e6).toFixed(0)} MB`);
        await shot(trackId);
      }
      throw 'done';
    }
    // What stood there while it was loading fades away first.
    await view.waitForTimeout(1200);
    await shot('menu');
    // As a visitor does it: nothing but the hand, until the car stands on the road.
    const start = inside.locator('.page-main .menu-item').first();
    if (mobile) await start.tap(); else await start.click();
    await inside.waitForFunction(() => ['countdown', 'racing', 'race'].includes(window.vetnang.stage()) || window.vetnang.game.session?.race?.player, null, { timeout: 40_000 });
    await view.waitForTimeout(1500);
    if (mobile) check('fills the screen of a phone by itself', await inside.evaluate(() => Boolean(document.fullscreenElement)));
    else {
      await view.keyboard.press('ArrowDown');
      await view.keyboard.press('Space');
      await view.keyboard.down('ArrowUp');
      const held = await inside.evaluate(() => window.vetnang.game.input.held?.size ?? -1);
      await view.waitForTimeout(300);
      await view.keyboard.up('ArrowUp');
      check('has the keys, and the page behind stays where it is', held === 1 && (await view.evaluate(() => scrollY)) === 0, `${held} held`);
    }
    check('makes sounds after the first press', await inside.evaluate(async () => { const { audio } = window.vetnang.game; await audio.bank?.loaded; return audio.context?.state !== 'suspended' && (audio.bank?.buffers.size ?? 0) > 40; }));
    await inside.evaluate(async () => {
      const v = window.vetnang;
      v.game.toMenu();
      for (let i = 0; i < 100 && v.stage() !== 'menu'; i++) await new Promise((done) => setTimeout(done, 50));
      await v.race({ trackId: 'oquyho', weatherId: 'first-snow', mode: 'snow', opponents: 0, daily: new Date().toISOString().slice(0, 10) });
      v.hold(); v.auto(); v.until(2660, 100);
    });
    await shot('avalanche');
    await inside.evaluate(async () => {
      const v = window.vetnang;
      v.auto();
      for (let s = 2700; s <= 4205; s += 40) {
        v.until(s, 10);
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      }
      v.until(4205, 120);
      v.step(4);
    });
    await view.waitForTimeout(1200);
    await shot('results');
    check('ends a run in the snow', await inside.evaluate(() => Boolean(document.querySelector('.page-results')?.offsetParent)));
    await inside.evaluate(async () => {
      document.querySelector('.result-card button').click();
      for (let i = 0; i < 60 && !document.querySelector('.postcard').naturalWidth; i++) await new Promise((done) => setTimeout(done, 50));
    });
    await view.waitForTimeout(500);
    await shot('postcard');
    const buttons = await inside.evaluate(() => [...document.querySelectorAll('.page-postcard .actions .btn')].map((b) => b.textContent));
    await inside.evaluate(() => {
      window.copied = '';
      document.addEventListener('copy', () => { window.copied = document.activeElement.value ?? String(getSelection()); }, true);
      navigator.share = ({ url }) => { window.copied = url; return Promise.resolve(); };
    });
    const link = inside.locator('.page-postcard .btn', { hasText: /link/i });
    if (mobile) await link.tap(); else await link.click();
    await view.waitForTimeout(500);
    const copied = await inside.evaluate(() => window.copied);
    check('gives a friend the address of the site', /https:\/\/cloudbreak\.alandev\.io\.vn\/\?duel=\d+-/.test(copied) && !/127\.0\.0\.1|itch\.zone/.test(copied), `${buttons.join(' | ')}: "${copied}"`);
    const album = () => inside.evaluate(() => Object.keys(window.vetnang.game.save.finds).length);
    const before = await album();
    inside = await open(view);
    const after = await album();
    check('knows the album again after a new visit', before > 0 && after === before, `${before} -> ${after}`);
  } catch (error) { if (error !== 'done') { failed++; console.log('[stopped]', String(error.stack ?? error).slice(0, 1200)); } }
  check('asks for no file that is not there', served.missing.length === 0, served.missing.slice(0, 5).join(' '));
  check('no error or warning', said.size === 0);
  for (const [text, n] of said) console.log(`     ${n}x ${text}`);
  clearTimeout(giveUp);
  await browser.close();
  game.close();
  around.close();
  process.exit(failed ? 1 : 0);
}
