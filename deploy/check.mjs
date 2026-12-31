// Checks a running copy of the game against its build: node deploy/check.mjs <address> <dist> [every nth file in full]
// Asks for every file the way the game does and compares size, type and cache time; every nth one byte by byte.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';

const [address, dist, nth = '1'] = process.argv.slice(2);
const base = address.replace(/\/$/, '');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.ktx2': 'image/ktx2', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.txt': 'text/plain' };
const wrong = [];
const expect = (ok, what) => void (ok || wrong.push(what));
const get = (path, options) => fetch(base + path, { redirect: 'manual', signal: AbortSignal.timeout(180_000), ...options });

const page = await get('/');
expect(page.status === 200 && (await page.text()) === readFileSync(join(dist, 'index.html'), 'utf8'), 'the page is not the one of this build');
expect(page.headers.get('content-security-policy')?.includes("'sha256-"), 'the page has no policy');
expect(page.headers.get('cache-control')?.includes('no-cache'), 'the page may be kept');
const missing = await get('/models/nothing.glb');
expect(missing.status === 404 && missing.headers.get('cache-control') === 'no-store', `a missing file: ${missing.status}, ${missing.headers.get('cache-control')}`);
expect((await get('/', { method: 'POST', body: 'x' })).status === 405, 'POST is not refused');

const files = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && !entry.name.endsWith('.gz') && entry.name !== 'index.html')
  .map((entry) => join(entry.parentPath, entry.name).slice(join(dist, '/').length))
  .sort();
let next = 0;
let received = 0;
const work = async () => {
  while (next < files.length) {
    const i = next++;
    const file = files[i];
    const bytes = readFileSync(join(dist, file));
    const version = file.startsWith('assets/') ? '' : `?v=${createHash('sha256').update(bytes).digest('hex').slice(0, 8)}`;
    const whole = i % Number(nth) === 0;
    try {
      const answer = await get(`/${file}${version}`, { method: whole ? 'GET' : 'HEAD' });
      expect(answer.status === 200, `${file}: ${answer.status}`);
      expect(answer.headers.get('content-type')?.startsWith(TYPES[extname(file)] ?? 'application/octet-stream'), `${file}: ${answer.headers.get('content-type')}`);
      expect(answer.headers.get('cache-control')?.includes('immutable'), `${file}: ${answer.headers.get('cache-control')}`);
      if (!whole) continue;
      const body = Buffer.from(await answer.arrayBuffer());
      received += body.length;
      expect(body.equals(bytes), `${file}: other content`);
    } catch (error) {
      wrong.push(`${file}: ${error}`);
    }
  }
};
await Promise.all(Array.from({ length: 6 }, work));
const [first] = files.filter((file) => file.endsWith('.webp') && !file.startsWith('assets/'));
const other = await get(`/${first}?v=00000000`, { method: 'HEAD' });
expect(other.status === 200 && other.headers.get('cache-control') === 'no-store', `another version: ${other.status}, ${other.headers.get('cache-control')}`);

console.log(`${files.length} files asked for, ${(received / 1e6).toFixed(0)} MB compared, ${wrong.length} wrong`);
for (const line of wrong.slice(0, 20)) console.log(`  ${line}`);
process.exitCode = wrong.length ? 1 : 0;
