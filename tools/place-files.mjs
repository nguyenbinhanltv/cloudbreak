/**
 * Writes down what a place fetches while it is built, in the order in which its parts ask, so that the game can ask for
 * all of it at once (`AssetManager.expect`). Needed again whenever a place gets or loses a file: one that is missing in
 * the list is only slower, one too many is a download for nothing.
 *
 *   npx vite build --outDir <folder> --emptyOutDir
 *   tools/heavy.sh node tools/place-files.mjs <folder> oquyho        writes src/tracks/oquyho/files.json
 *
 * The list stays without effect until the `world.ts` of the track names it.
 */
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright-core';

const [dist, track] = process.argv.slice(2);
if (!dist || !track) throw new Error('node tools/place-files.mjs <build> <track>');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm' };

let asked = [];
const server = createServer((request, response) => {
  const name = normalize(decodeURIComponent(request.url.split('?')[0])).slice(1) || 'index.html';
  const file = join(dist, name);
  if (!existsSync(file) || !statSync(file).isFile()) return void response.writeHead(404).end();
  asked.push(name);
  response.writeHead(200, { 'content-type': TYPES[extname(name)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
/** Everything one visitor fetches for this place, without the cars. */
async function visit(quality) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  // Not in the snow mode: that would fetch the place behind the menu, before anybody counts.
  await page.addInitScript((q) => localStorage.setItem('vetnang.save.v1', JSON.stringify({ settings: { quality: q }, selection: { mode: 'quick' } })), quality);
  await page.goto(`http://127.0.0.1:${server.address().port}/?debug`);
  await page.waitForFunction(() => document.documentElement.dataset.ready === 'true', null, { timeout: 60_000 });
  await page.waitForTimeout(1500);
  asked = [];
  await page.evaluate((trackId) => window.vetnang.race(trackId === 'oquyho' ? { mode: 'snow', kind: 'first' } : { trackId, mode: 'quick' }, false), track);
  await page.context().close();
  // The dragon is only for the snow, and the list for every race there.
  return [...new Set(asked)].filter((name) => !name.endsWith('/dragon.glb') && !name.startsWith('assets/') && !name.includes('/vehicles/') && !name.includes('audio/'));
}

// High takes the pictures as WebP, Medium their compressed copies, each in the size of its preset.
const plain = await visit('high');
const packed = await visit('medium');
await browser.close();
server.close();

const list = {
  files: plain.filter((name) => !name.endsWith('.webp')),
  pictures: plain.filter((name) => name.endsWith('.webp')),
  copies: packed.filter((name) => name.endsWith('.ktx2')).map((name) => name.replace(/^ktx2\/\d+\/|\.ktx2$/g, '')),
};
writeFileSync(join(import.meta.dirname, `../src/tracks/${track}/files.json`), `${JSON.stringify(list, null, 1)}\n`);
console.log(`${track}: ${list.files.length} files, ${list.pictures.length} pictures, ${list.copies.length} compressed copies`);
process.exit(0);
