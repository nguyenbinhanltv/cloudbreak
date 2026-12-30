/**
 * Headless screenshots with the real GPU.
 *   node tools/shot.mjs <url|path> <out.png> [--size 1280x720] [--dpr 1] [--ready "js expression"] [--timeout 45000] [--limit 150000]
 *                       [--eval "js to run before the shot"] [--after 300] [--mobile]
 *                       [--settings '{"language":"vi","quality":"low"}']
 * A path like /dev/car.html needs DEV_URL, the address of the dev server: export DEV_URL=http://127.0.0.1:5317
 * Repeat --eval and --out to take several shots from one page load:
 *   node tools/shot.mjs / a.png --eval "x()" --out b.png --eval "y()" --out c.png
 * Console errors and page errors are printed, and the exit code is 2 when there are any.
 */
import { chromium } from 'playwright-core';
import { devUrl } from './dev-url.mjs';

const args = process.argv.slice(2);
const target = args.shift() ?? '/';
const url = target.startsWith('http') ? target : devUrl() + target;
const first = args.shift();
const opt = { size: '1280x720', dpr: '1', ready: 'true', timeout: '45000', limit: '150000', after: '300', settings: '', mobile: false };
const shots = [{ out: first, evals: [] }];
while (args.length) {
  const a = args.shift();
  if (a === '--mobile') opt.mobile = true;
  else if (a === '--eval') shots[shots.length - 1].evals.push(args.shift());
  else if (a === '--out') shots.push({ out: args.shift(), evals: [] });
  else if (a.startsWith('--')) opt[a.slice(2)] = args.shift();
}
const [width, height] = opt.size.split('x').map(Number);
// A page that hangs must not hold its slot of tools/heavy.sh for ever.
setTimeout(() => {
  console.log(`[gave up] nothing finished within ${opt.limit} ms`);
  process.exit(3);
}, Number(opt.limit)).unref();
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});
const HOT_RELOAD_STUB = `
const styles = new Map();
const nothing = () => {};
export const createHotContext = () => new Proxy({ data: {} }, { get: (o, k) => (k in o ? o[k] : nothing) });
export const updateStyle = (id, css) => {
  let s = styles.get(id);
  if (!s) { s = document.createElement('style'); document.head.append(s); styles.set(id, s); }
  s.textContent = css;
};
export const removeStyle = (id) => { styles.get(id)?.remove(); styles.delete(id); };
export const injectQuery = (url) => url;
export class ErrorOverlay {}
`;
let errors = 0;
let broken = null;
const failed = new Promise((_, reject) => { broken = reject; });
failed.catch(() => {});
try {
  const context = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: Number(opt.dpr), hasTouch: opt.mobile, isMobile: opt.mobile,
  });
  const page = await context.newPage();
  // As if the player had chosen them on an earlier visit.
  if (opt.settings) await page.addInitScript((settings) => {
    localStorage.getItem('vetnang.save.v1') ?? localStorage.setItem('vetnang.save.v1', JSON.stringify({ settings }));
  }, JSON.parse(opt.settings));
  await page.route('**/favicon.ico', (r) => r.fulfill({ status: 204, body: '' }));
  // Without Vite's hot-reload client, somebody saving a file cannot reload the page in the middle of a series of shots.
  await page.route('**/@vite/client', (r) => r.fulfill({ contentType: 'text/javascript', body: HOT_RELOAD_STUB }));
  page.on('console', (m) => {
    if (m.type() === 'error') { errors++; console.log('[console.error]', m.text().slice(0, 1500)); }
    else if (m.type() === 'warning') console.log('[warn]', m.text().slice(0, 300));
    else if (m.text().startsWith('[shot]')) console.log(m.text());
  });
  page.on('pageerror', (e) => {
    errors++;
    console.log('[pageerror]', String(e.stack ?? e).slice(0, 1500));
    // An uncaught error before the page is ready means it never will be: do not wait for the timeout.
    setTimeout(() => broken(new Error('the page failed before it was ready')), 1500);
  });
  await page.goto(url, { waitUntil: 'load', timeout: Number(opt.timeout) });
  await Promise.race([page.waitForFunction(opt.ready, null, { timeout: Number(opt.timeout), polling: 100 }), failed]);
  for (const shot of shots) {
    for (const code of shot.evals) {
      const value = await page.evaluate(code);
      if (value !== undefined && value !== null) console.log('[eval]', typeof value === 'string' ? value : JSON.stringify(value));
    }
    await page.waitForTimeout(Number(opt.after));
    if (shot.out && shot.out !== '-') await page.screenshot({ path: shot.out });
  }
} catch (error) {
  errors++;
  console.log('[failed]', String(error.message ?? error).slice(0, 400));
} finally {
  await browser.close();
}
process.exit(errors ? 2 : 0);
