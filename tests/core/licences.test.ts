import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '../..');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');

it('the licences of everything that ships with the game are the present ones, in full', () => {
  const all = read('THIRD-PARTY-LICENSES.txt');
  // The mark at the front tells a browser that this is UTF-8, whatever the web server says.
  expect(all.startsWith('\uFEFF')).toBe(true);
  for (const path of ['three/LICENSE', 'meshoptimizer/LICENSE.md', '@fontsource-variable/archivo/LICENSE', '@fontsource-variable/saira/LICENSE']) {
    expect(all.includes(read(`node_modules/${path}`).trim()), path).toBe(true);
  }
  expect(all).toContain('Binomial LLC');
  expect(all).toContain('TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION');
  expect(all).toContain('For Zstandard software');
  // A new package that ships needs its text here.
  expect(Object.keys((JSON.parse(read('package.json')) as { dependencies: object }).dependencies).sort())
    .toEqual(['@fontsource-variable/archivo', '@fontsource-variable/saira', 'three']);
});
