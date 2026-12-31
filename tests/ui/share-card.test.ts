import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const page = readFileSync('index.html', 'utf8');
const tag = (name: string): string | undefined => new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`).exec(page)?.[1];

/** Width and height as the first frame of a JPEG has them. */
function sizeOf(file: Buffer): [width: number, height: number] {
  for (let at = 2; at < file.length; at += 2 + file.readUInt16BE(at + 2)) if (file[at + 1] >= 0xc0 && file[at + 1] <= 0xc2) return [file.readUInt16BE(at + 7), file.readUInt16BE(at + 5)];
  throw new Error('No frame in it');
}

describe('the card of a pasted link', () => {
  it('has a name, a sentence and a picture with a whole address', () => {
    expect(tag('og:title')).toContain('CLOUDBREAK');
    expect(tag('og:description')!.length).toBeLessThan(160);
    expect(tag('twitter:card')).toBe('summary_large_image');
    expect(new URL(tag('og:image')!).origin).toBe(new URL(tag('og:url')!).origin);
  });

  it('names a picture that is there, as large as it says and small enough to be fetched', () => {
    const file = `public${new URL(tag('og:image')!).pathname}`;
    expect(sizeOf(readFileSync(file))).toEqual([Number(tag('og:image:width')), Number(tag('og:image:height'))]);
    expect(statSync(file).size).toBeLessThan(200_000);
  });

  it('is put on the server, which knows what it is', () => {
    const name = new URL(tag('og:image')!).pathname;
    expect(readFileSync('Dockerfile', 'utf8')).toContain(`/app/dist${name} `);
    expect(readFileSync('deploy/nginx.conf', 'utf8')).toMatch(/image\/jpeg jpg;/);
  });
});
