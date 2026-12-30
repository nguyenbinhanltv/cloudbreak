import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { TRACKS, buildCatalog } from '../../src/config/GameConfig';
import { WEATHERS } from '../../src/config/WeatherPresets';
import { SaveData } from '../../src/core/SaveData';
import { DEFAULT_LANGUAGE, language, setLanguage, t, type LocalText } from '../../src/i18n';
import { en } from '../../src/i18n/en';
import { vi } from '../../src/i18n/vi';
import { hasWorld, loadWorld } from '../../src/tracks/worlds';

const VIETNAMESE = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;

/** Every text of a language with its path. Sentences with values are called with samples. */
function texts(node: unknown, path = ''): [string, string][] {
  if (typeof node === 'string') return [[path, node]];
  if (typeof node === 'function') return texts((node as (...a: unknown[]) => unknown)(...(node.length === 2 ? [2, 4] : ['7'])), path);
  return Object.entries(node as object).flatMap(([key, value]) => texts(value, path ? `${path}.${key}` : key));
}

afterEach(() => void setLanguage(DEFAULT_LANGUAGE));

describe('languages', () => {
  it('start in English, also with an old or broken save', () => {
    expect(language).toBe('en');
    const save = (settings: object): SaveData => new SaveData({ getItem: () => JSON.stringify({ settings }), setItem: () => undefined });
    expect(save({}).settings.language).toBe('en');
    expect(save({ language: 'vi' }).settings.language).toBe('vi');
    expect(save({ language: 7 }).settings.language).toBe('en');
    expect(setLanguage('toString')).toBe('en');
    expect(setLanguage('fr')).toBe('en');
  });

  it('change every text that is read afterwards', () => {
    expect(t.menu.race).toBe('Race now');
    setLanguage('vi');
    expect(t.menu.race).toBe('Đua ngay');
  });

  it('have the same texts, none of them empty', () => {
    const [a, b] = [texts(en), texts(vi)].map((list) => new Map(list));
    // "before" is only used by languages that put a word in front of the place.
    const optional = /^boost\.levels\.0$|^tracks\.levels\.0$|\.before$/;
    expect([...b.keys()].sort()).toEqual([...a.keys()].sort());
    for (const [path, text] of [...a, ...b]) if (!optional.test(path)) expect(text.trim(), path).not.toBe('');
  });

  it('keep Vietnamese out of English, except for names of places', () => {
    // \s because a no-break space may hold a name together on one line.
    const names = /Hải\sVân(\sQuan)?|Bạch\sMã|Lăng\sCô|Đồn\sCả|Trường\sSơn|Nho\sQuế|Đà\sLạt/g;
    for (const [path, text] of texts(en)) expect(text.replace(names, ''), path).not.toMatch(VIETNAMESE);
    const { tracks, paints, vehicles } = buildCatalog();
    const data: LocalText[] = [
      ...tracks.flatMap((track) => [track.subtitle, track.description, ...track.tips]), ...paints.map((p) => p.name), ...vehicles.map((v) => v.tagline),
      ...TRACKS.flatMap((track) => track.zones.map((zone) => zone.name)),
    ];
    for (const text of data) {
      // Tracks speak of many places: a word in capitals is a name.
      expect(text.en.replace(/\p{Lu}[\p{L}]*/gu, '')).not.toMatch(VIETNAMESE);
      expect(text.en.trim()).not.toBe('');
      expect(text.vi.trim()).not.toBe('');
    }
  });

  it('name every place that a world adds to the loading screen', async () => {
    for (const { id } of TRACKS.filter((track) => hasWorld(track.id))) {
      const world = await loadWorld(id);
      const lines = [...Object.values(world.loading ?? {}), ...(world.extras?.() ?? []).flatMap((extra) => (extra.label ? [extra.label] : []))];
      for (const line of lines) for (const text of [line.en, line.vi]) expect(text.trim(), id).not.toBe('');
    }
  });

  it('name every weather', () => {
    for (const { id } of WEATHERS) {
      expect(en.weathers[id], id).toBeTruthy();
      expect(vi.weathers[id], id).toBeTruthy();
    }
  });

  it('spells places in English', () => {
    const place = (n: number): string => en.race.place(n, 30).split(' ')[0];
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(place)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd']);
    expect(en.opponents(1)).toBe('1 opponent');
  });
});

describe('source code', () => {
  /** Texts belong in the language files; only names and lettering that stands in the world may be written elsewhere. */
  it('has no Vietnamese text outside the language files and the data', () => {
    const allowed = /^(i18n|tracks)\/|^config\/(VehicleConfig|Rivals)\.ts$|^racing\/OpponentAI\.ts$|^world\/(road\/roadPaint|Trophy)\.ts$|^vehicle\/|^ui\/findIcons\.ts$/;
    const files = (dir: string): string[] =>
      readdirSync(join('src', dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []));
    const found: string[] = [];
    for (const file of files('')) {
      if (allowed.test(file)) continue;
      const code = readFileSync(join('src', file), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      for (const literal of code.match(/'[^'\n]*'|`[^`]*`|"[^"\n]*"/g) ?? []) if (VIETNAMESE.test(literal)) found.push(`${file}: ${literal}`);
    }
    expect(found).toEqual([]);
  });
});
