import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The builds for the site and for itch.io, in a browser that opened them under `href`. */
async function hostAt(place: 'web' | 'itch', href: string) {
  const { origin, pathname } = new URL(href);
  vi.stubGlobal('location', { href, origin, pathname });
  return (await import(`../../src/host/${place}.ts`)).default as import('../../src/host/Host').Host;
}

describe('the address that a friend gets', () => {
  const copied: string[] = [];

  beforeEach(() => {
    copied.length = 0;
    vi.resetModules();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal('navigator', { clipboard: { writeText: (text: string) => Promise.resolve(void copied.push(text)) } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('is the page itself on the open web, wherever somebody has put it', async () => {
    const host = await hostAt('web', 'https://example.org/games/cloudbreak/?v=3');
    expect(host.home).toBe('https://example.org/games/cloudbreak/');
    expect(await host.invite('5-du-1', 'CLOUDBREAK', 'Your turn:')).toBe('copied');
    expect(copied).toEqual(['Your turn: https://example.org/games/cloudbreak/?duel=5-du-1']);
  });

  it('is the site on itch.io, never the file server that the frame shows', async () => {
    const host = await hostAt('itch', 'https://html-classic.itch.zone/html/12345678/index.html?v=1');
    expect(host.home).toBe('https://cloudbreak.alandev.io.vn/');
    expect(await host.invite('5-du-1', 'CLOUDBREAK', 'Your turn:')).toBe('copied');
    expect(copied).toEqual(['Your turn: https://cloudbreak.alandev.io.vn/?duel=5-du-1']);
  });
});
