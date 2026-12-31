import { execFileSync } from 'node:child_process';
import { readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { assetManifest, hostOf } from '../vite.config';

const ROOT = join(import.meta.dirname, '..');
const OUT = join(import.meta.dirname, 'dist');
const ZIP = join(import.meta.dirname, 'cloudbreak-itch.zip');
/** What itch.io takes: https://itch.io/docs/creators/html5#zip-file-requirements, read on 2026-12-31. */
const MOST = { files: 1000, bytes: 500e6, one: 200e6, path: 240 };

/** Packs the build into the file that itch.io wants, and stops when it would be turned away there. */
function forItch(): Plugin {
  return {
    name: 'for-itch',
    closeBundle: {
      order: 'post',
      sequential: true,
      handler() {
        const files = readdirSync(OUT, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name).slice(OUT.length + 1));
        const sizes = files.map((name) => statSync(join(OUT, name)).size);
        const all = sizes.reduce((sum, size) => sum + size, 0);
        const wrong = [
          files.length > MOST.files && `${files.length} files`,
          all > MOST.bytes && `${Math.round(all / 1e6)} MB in all`,
          ...files.map((name, i) => (sizes[i] > MOST.one || name.length > MOST.path || !/^[\w./@-]+$/.test(name)) && name),
        ].filter(Boolean);
        if (wrong.length) this.error(`itch.io would not take this: ${wrong.join(', ')}`);
        rmSync(ZIP, { force: true });
        // Without the extra fields of a Mac. index.html has to be at the top, not in a folder.
        execFileSync('zip', ['-q', '-r', '-X', ZIP, '.', '-x', '.*'], { cwd: OUT });
        console.log(`itch/cloudbreak-itch.zip: ${files.length} files, ${Math.round(all / 1e6)} MB, packed ${Math.round(statSync(ZIP).size / 1e6)} MB`);
      },
    },
  };
}

/** The version for itch.io: npm run build:itch. It goes to itch/dist/ and itch/cloudbreak-itch.zip. */
export default defineConfig({
  root: ROOT,
  base: './',
  plugins: [assetManifest(), hostOf('itch'), forItch()],
  build: { target: 'es2023', outDir: OUT, emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 1200 },
});
