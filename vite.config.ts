import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { defineConfig, type Plugin, type ResolvedConfig } from 'vite';

/** Written by tools/ktx2.py: size and fingerprint of the pictures each copy was made of. */
interface KtxIndex {
  /** Pictures that no track shows. */
  unused: string[];
  files: Record<string, { from: Record<string, [bytes: number, hash: string]>; bytes: number }>;
}

/** Path inside public/ to size and version. The version is empty on the dev server, which never lets a browser keep an old file. */
type FileList = Record<string, [bytes: number, version: string]>;

/** Files below public/ that the game never asks for: only tools, Blender and pages in dev/ do. */
const ONLY_FOR_TOOLS = ['tracks/', 'models/landmarks/houses.glb'];

/**
 * `virtual:assets` lists every file under public/, so that the game knows which optional assets exist without probing
 * the server (which would log a 404 for each missing one), how much there is to download, and under which address:
 * the version in it changes with the content, or players who come back after an update would drive the new road over the
 * old land in their cache.
 * Compressed copies of textures count only while the WebP they were made of have not changed since (tools/ktx2.py).
 * What the game never asks for is neither listed nor shipped in a build.
 */
export function assetManifest(): Plugin {
  const id = '\0virtual:assets';
  const root = join(import.meta.dirname, 'public');
  const walk = (dir: string, out: Record<string, number>): Record<string, number> => {
    for (const name of readdirSync(dir)) {
      if (name.startsWith('.')) continue;
      const path = join(dir, name);
      const stat = statSync(path);
      if (stat.isDirectory()) walk(path, out);
      else out[relative(root, path).split(sep).join('/')] = stat.size;
    }
    return out;
  };
  const index = join(import.meta.dirname, 'tools', 'ktx2.json');
  let config: ResolvedConfig | null = null;
  const read = (): KtxIndex => (existsSync(index) ? JSON.parse(readFileSync(index, 'utf8')) : { unused: [], files: {} });
  const list = (): FileList => {
    const files = walk(root, {});
    const { files: copies, unused } = read();
    for (const name of Object.keys(files)) {
      if (!name.startsWith('ktx2/')) continue;
      const copy = copies[name];
      if (!copy || files[name] !== copy.bytes || Object.entries(copy.from).some(([source, [bytes]]) => files[source] !== bytes)) delete files[name];
    }
    const build = config?.command === 'build';
    if (build) for (const name of Object.keys(files)) if ([...ONLY_FOR_TOOLS, ...unused].some((path) => name.startsWith(path))) delete files[name];
    const version = (name: string): string => (build ? createHash('sha256').update(readFileSync(join(root, name))).digest('hex').slice(0, 8) : '');
    return Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, [bytes, version(name)]]));
  };
  return {
    name: 'asset-manifest',
    configResolved: (resolved) => void (config = resolved),
    resolveId: (source) => (source === 'virtual:assets' ? id : null),
    load: (source) => (source === id ? `export default ${JSON.stringify(list())}` : null),
    configureServer(server) {
      const refresh = (path: string): void => {
        if (!path.startsWith(root) && path !== index) return;
        const module = server.moduleGraph.getModuleById(id);
        if (module) server.moduleGraph.invalidateModule(module);
      };
      server.watcher.add(index);
      server.watcher.on('add', refresh).on('unlink', refresh).on('change', refresh);
    },
    closeBundle() {
      if (config?.command !== 'build') return;
      for (const path of [...ONLY_FOR_TOOLS, ...read().unused]) rmSync(join(resolve(config.root, config.build.outDir), path), { recursive: true, force: true });
    },
  };
}

/** `virtual:host`: what the game asks of the place it runs in (src/host/). The builds for itch.io and RUN take theirs (itch/vite.config.ts, run/vite.config.ts). */
export function hostOf(place: 'web' | 'itch' | 'run'): Plugin {
  return { name: 'host', resolveId: (source) => (source === 'virtual:host' ? join(import.meta.dirname, 'src/host', `${place}.ts`) : null) };
}

export default defineConfig({
  base: './',
  plugins: [assetManifest(), hostOf('web')],
  server: { host: '127.0.0.1', port: 5317, strictPort: true, watch: { ignored: ['**/blender/**', '**/docs/**'] } },
  build: { target: 'es2023', assetsInlineLimit: 0, chunkSizeWarningLimit: 1200 },
  test: {
    // src/host/run.ts is tried without the SDK of RUN, which is not part of this project.
    alias: { '@series-inc/rundot-game-sdk/api': join(import.meta.dirname, 'tools/run-standin.ts') },
    environment: 'node', include: ['tests/**/*.test.ts'], testTimeout: 60_000,
  },
} as Parameters<typeof defineConfig>[0]);
