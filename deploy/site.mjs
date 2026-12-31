// Prepares a finished build for nginx: node deploy/site.mjs <dist> <site.conf>
// 1. Writes a .gz next to every file that shrinks. Textures and terrain are packed already.
// 2. Writes what nginx has to know about this very build: the version of every file, and the page's own script.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { gzipSync } from 'node:zlib';

const [dist, conf] = process.argv.slice(2);
const SHRINKS = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt', '.wasm', '.glb']);
const KNOWN = new Set(['assets', 'environments', 'ktx2', 'models', 'textures', 'index.html', 'icon.svg', 'share.jpg']);

// The Dockerfile copies these by name. Something new at the top must not be left out in silence.
const strange = readdirSync(dist).filter((name) => !KNOWN.has(name) && !(statSync(join(dist, name)).isDirectory() && !readdirSync(join(dist, name)).length));
if (strange.length) throw new Error(`The Dockerfile does not copy: ${strange.join(', ')}`);

const files = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && !entry.name.endsWith('.gz'))
  .map((entry) => join(entry.parentPath, entry.name).slice(join(dist, '/').length));
const versions = [];
for (const file of files) {
  const bytes = readFileSync(join(dist, file));
  if (SHRINKS.has(extname(file))) writeFileSync(join(dist, `${file}.gz`), gzipSync(bytes, { level: 9 }));
  // The same version as in vite.config.ts. Files in assets/ carry theirs in the name.
  if (!file.startsWith('assets/')) versions.push(`  "/${file}?v=${createHash('sha256').update(bytes).digest('hex').slice(0, 8)}" "public, max-age=31536000, immutable";`);
}

const page = readFileSync(join(dist, 'index.html'), 'utf8');
const scripts = [...page.matchAll(/<script>([^]*?)<\/script>/g)].map(([, code]) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`);
const policy = [
  "default-src 'self'",
  // Meshopt and Basis Universal are WebAssembly, and the glue code of Basis builds functions from text. Without
  // 'unsafe-eval' the compressed textures stay out, and Low downloads twice as much.
  `script-src 'self' 'unsafe-eval' ${scripts.join(' ')}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "connect-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self' https://alandev.io.vn",
].join('; ');

writeFileSync(conf, `# Written by deploy/site.mjs for one build.
# Room for some hundred long addresses. nginx wants to know before the first map.
map_hash_bucket_size 256;
map_hash_max_size 8192;

map $host $policy { default "${policy}"; }

# How long a browser and Cloudflare may keep a file: for good if its address names this very content. An address with
# another version comes from a page of another release. It gets the file, but nobody may keep it under that address.
map "$uri?$args" $keep {
  default "no-cache";
  "~^/assets/" "public, max-age=31536000, immutable";
  "~\\?v=" "no-store";
${versions.join('\n')}
}
`);
console.log(`${files.length} files, ${versions.length} versions, ${scripts.length} script of the page`);
