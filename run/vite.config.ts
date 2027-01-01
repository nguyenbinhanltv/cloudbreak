import { constants, copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { assetManifest, hostOf } from '../vite.config';

const ROOT = join(import.meta.dirname, '..');
const OUT = join(import.meta.dirname, 'dist');
/** `RUN_STANDIN=1`: the stand-in of tools/run-frame.mjs instead of the SDK, to try the build without an account. Never upload that. */
const STANDIN = process.env.RUN_STANDIN === '1';
const SDK = '@series-inc/rundot-game-sdk/api';

/**
 * RUN serves the files below cdn-assets/ from its own servers; everything else goes into the bundle. Its command takes them
 * from public/cdn-assets/ of the project it is started in, which is run/, and leaves those of the bundle out.
 */
function forRun(): Plugin {
  return {
    name: 'for-run',
    enforce: 'pre',
    // The SDK is installed in this folder, not in that of the game.
    async resolveId(source) {
      if (source !== SDK) return null;
      if (STANDIN) return join(ROOT, 'tools/run-standin.ts');
      if (!existsSync(join(import.meta.dirname, 'node_modules', dirname(SDK)))) this.error('The SDK of RUN is not installed. See run/README.md.');
      return this.resolve(source, join(import.meta.dirname, 'index.js'), { skipSelf: true });
    },
    // The frame may refuse a script that is written into the page.
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        // The SDK may only be passed on together with its license.
        const inside = new Set(Object.values(bundle).flatMap((file) => (file.type === 'chunk' ? file.moduleIds : [])).map((id) => /^.*\/run\/node_modules\/(?:@[^/]+\/)?[^/]+/.exec(id)?.[0]));
        const licenses = [...inside].filter((folder) => folder !== undefined).map((folder) => {
          const { name, version, license } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as Record<string, string>;
          const file = readdirSync(folder).find((entry) => /^licen[sc]e/i.test(entry));
          return `${name} ${version}\n\n${file ? readFileSync(join(folder, file), 'utf8') : license}`;
        });
        if (licenses.length) this.emitFile({ type: 'asset', fileName: 'assets/RUN-SDK-LICENSE.txt', source: licenses.join('\n\n----\n\n') });
        const page = bundle['index.html'];
        if (page?.type !== 'asset') return;
        // The card that a pasted link shows is that of the site. RUN makes its own.
        page.source = String(page.source).replace(/\s*<!-- What a friend sees[^>]*-->|\s*<meta (?:property="og:|name="twitter:)[^>]*>/g, '').replace(/<script>([\s\S]*?)<\/script>/, (_all, code: string) => {
          this.emitFile({ type: 'asset', fileName: 'assets/first.js', source: code });
          return '<script src="./assets/first.js"></script>';
        });
      },
    },
    closeBundle: {
      order: 'post',
      sequential: true,
      handler() {
        const cdn = join(OUT, 'cdn-assets');
        rmSync(cdn, { recursive: true, force: true });
        mkdirSync(cdn, { recursive: true });
        rmSync(join(OUT, 'share.jpg'), { force: true });
        const inBundle = new Set(['assets', 'cdn-assets', 'index.html', 'icon.svg']);
        for (const name of readdirSync(OUT)) if (!inBundle.has(name)) renameSync(join(OUT, name), join(cdn, name));
        const uploaded = join(import.meta.dirname, 'public/cdn-assets');
        rmSync(uploaded, { recursive: true, force: true });
        cpSync(cdn, uploaded, { recursive: true, mode: constants.COPYFILE_FICLONE });
        const thumbnail = join(import.meta.dirname, 'public/thumbnail.jpg');
        if (existsSync(thumbnail)) copyFileSync(thumbnail, join(OUT, 'thumbnail.jpg'));
      },
    },
  };
}

/** The version for RUN: npx vite build --config run/vite.config.ts. It goes to run/dist/. */
export default defineConfig({
  root: ROOT,
  base: './',
  plugins: [assetManifest(), hostOf('run'), forRun()],
  build: { target: 'es2022', outDir: OUT, emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 1600 },
});
