/**
 * The moments of a race the design asks to be judged by, photographed from the running game.
 *   DEV_URL=http://127.0.0.1:5317 tools/heavy.sh node tools/scenes.mjs <outDir> [scene ...] [--track haivan] [--size 1920x1080]
 *       [--quality high] [--query "f11=0"] [--weather id] [--url <address of a built game, instead of DEV_URL>]
 * Without names every scene is taken. Scenes are independent of each other: each one starts from a fresh grid.
 *
 * Every track has: menu grid launch straight hairpin drift nitro signature finish photo results, and jump and landing
 * where there is a ramp. Their stations are derived from the road. `tools/scenes/<track>.json` replaces any of them and
 * adds pictures of its own, all fields optional:
 *   { "places": { "bridge": 1210 },                            more pictures, driven to that station
 *     "signature": 1500, "straight": 2660, "hairpin": 1365, "finish": 3520,
 *     "drift": { "s": 1322, "d": 2.4, "kmh": 95, "steer": -1 },      steer +1 = left, a second and a half of drifting
 *     "nitro": { "from": 2560, "d": 1, "kmh": 210, "to": 2735 },
 *     "jump": { "s": 2740, "d": 5, "kmh": 190, "to": 2830 } }
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { devUrl } from './dev-url.mjs';

const args = process.argv.slice(2);
const opt = { size: '1920x1080', url: '', quality: '', weather: '', opponents: '3', track: 'haivan', query: '' };
const names = [];
const out = args.shift();
while (args.length) {
  const a = args.shift();
  if (a.startsWith('--')) opt[a.slice(2)] = args.shift();
  else names.push(a);
}
opt.url ||= `${devUrl()}/`;
const file = new URL(`./scenes/${opt.track}.json`, import.meta.url);
const own = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};

/** Runs in the page: what the road itself says about where to look. */
function derive(def, own) {
  const middle = (b) => (b.from + b.to) / 2;
  const inside = def.bends.filter((b) => b.from > 250 && b.to < def.length - 100);
  const bends = inside.length ? inside : def.bends;
  const tight = bends.reduce((a, b) => (Math.min(b.radius, b.radiusEnd ?? b.radius) < Math.min(a.radius, a.radiusEnd ?? a.radius) ? b : a));
  // The longest piece between two bends.
  const ends = [0, ...def.bends.flatMap((b) => [b.from, b.to]), def.length];
  let from = 0;
  let to = 0;
  for (let i = 0; i < ends.length; i += 2) if (ends[i + 1] - ends[i] > to - from) [from, to] = [ends[i], ends[i + 1]];
  const long = Math.max(0, to - from);
  // The steepest, longest look down is what a track is remembered by.
  const view = [...(def.views ?? [])].filter((v) => v.from >= 0 && v.to <= def.length).sort((a, b) => b.drop * (b.open ?? 1) * Math.min(300, b.to - b.from) - a.drop * (a.open ?? 1) * Math.min(300, a.to - a.from))[0];
  const ramp = def.ramps[0];
  const turn = tight.dir === 'L' ? 1 : -1;
  return {
    straight: from + long * 0.5,
    hairpin: tight.from + (tight.to - tight.from) * 0.2,
    signature: view ? middle(view) : def.length / 2,
    drift: { s: tight.from - 8, d: 2.4 * turn, kmh: 95, steer: turn },
    nitro: { from: from + 10, d: 0, kmh: 190, to: from + 10 + Math.min(175, long * 0.8) },
    jump: ramp ? { s: ramp.from - 56, d: (ramp.dMin + ramp.dMax) / 2, kmh: 190, to: ramp.to + 14 } : null,
    finish: def.length - 80,
    ...own,
  };
}

/** Runs in the page. `v` is the debug handle, `at` the stations of this track. */
const SCENES = {
  menu: null,
  grid: async (v) => { await v.race({}, false); v.step(2.2, { throttle: 1 }); },
  launch: async (v) => { await v.race(); v.auto(); v.step(3.2); },
  straight: async (v, at) => { await v.race(); v.auto(); v.until(at.straight); v.step(0.3); },
  hairpin: async (v, at) => { await v.race(); v.auto(); v.until(at.hairpin); },
  signature: async (v, at) => { await v.race(); v.auto(); v.until(at.signature); },
  drift: async (v, { drift }) => {
    await v.race({ opponents: 0 });
    v.place(drift.s, drift.d, drift.kmh);
    v.step(0.25, { throttle: 1 });
    v.step(1.35, { throttle: 0.8, steer: drift.steer, drift: true });
  },
  nitro: async (v, { nitro }) => {
    await v.race();
    v.auto();
    v.place(nitro.from, nitro.d, nitro.kmh);
    v.game.session.race.player.setEnergy(100);
    v.until(nitro.to);
  },
  jump: async (v, { jump }) => {
    if (!jump) throw new Error('this track has no ramp');
    await v.race({ opponents: 0 });
    v.place(jump.s, jump.d, jump.kmh);
    v.until(jump.to, 6);
  },
  landing: async (v, { jump }) => {
    if (!jump) throw new Error('this track has no ramp');
    await v.race({ opponents: 0 });
    v.place(jump.s, jump.d, jump.kmh);
    const fly = (grounded) => { for (let i = 0; i < 240 && v.state().grounded !== grounded; i++) v.step(1 / 60, { throttle: 1 }); };
    fly(false);
    v.step(0.4, { throttle: 1 });
    fly(true);
    v.step(0.12, { throttle: 1 });
  },
  finish: async (v, at) => { await v.race(); v.auto(); v.until(at.finish); },
  photo: async (v) => { await v.race(); v.auto(); v.until(v.road().length); v.step(0.55); },
  results: async (v) => { await v.race(); v.auto(); v.until(v.road().length); v.step(5); },
};

mkdirSync(out, { recursive: true });
const [width, height] = opt.size.split('x').map(Number);
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});
let errors = 0;
try {
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
  await page.route('**/@vite/client', (r) => r.fulfill({
    contentType: 'text/javascript',
    body: `const s=new Map(),n=()=>{};export const createHotContext=()=>new Proxy({data:{}},{get:(o,k)=>k in o?o[k]:n});
export const updateStyle=(i,c)=>{let e=s.get(i);if(!e){e=document.createElement('style');document.head.append(e);s.set(i,e)}e.textContent=c};
export const removeStyle=(i)=>{s.get(i)?.remove();s.delete(i)};export const injectQuery=(u)=>u;export class ErrorOverlay{}`,
  }));
  page.on('console', (m) => {
    if (m.type() === 'error') { errors++; console.log('[console.error]', m.text().slice(0, 900)); }
  });
  page.on('pageerror', (e) => { errors++; console.log('[pageerror]', String(e.stack ?? e).slice(0, 1200)); });
  if (opt.quality) await page.addInitScript((q) => {
    localStorage.setItem('vetnang.save.v1', JSON.stringify({ settings: { quality: q } }));
  }, opt.quality);
  await page.goto(`${opt.url}?debug${opt.query && `&${opt.query}`}`, { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction('document.documentElement.dataset.ready === "true"', null, { timeout: 30000 });
  const at = await page.evaluate(`(${derive.toString()})(window.vetnang.road(${JSON.stringify(opt.track)}), ${JSON.stringify(own)})`);
  for (const name of Object.keys(at.places ?? {})) SCENES[name] = async (v, { places }) => { await v.race(); v.auto(); v.until(places[v.scene]); };
  const list = names.length ? names : Object.keys(SCENES).filter((name) => at.jump || (name !== 'jump' && name !== 'landing'));
  for (const name of list) {
    const t0 = Date.now();
    const scene = SCENES[name];
    if (scene === undefined) { console.log(`unknown scene ${name}, there are: ${Object.keys(SCENES).join(' ')}`); continue; }
    if (scene) {
      await page.evaluate(`(async () => {
        const v = window.vetnang;
        v.hold();
        const race = v.race;
        const base = ${JSON.stringify({ trackId: opt.track, opponents: Number(opt.opponents), ...(opt.weather ? { weatherId: opt.weather } : {}) })};
        // Titles run on the browser's clock while the race is stepped faster than real time: let them finish at once.
        const settle = () => document.getAnimations().forEach((a) => a.effect?.getTiming().iterations !== Infinity && a.finish());
        const w = Object.create(v, { scene: { value: ${JSON.stringify(name)} }, race: { value: async (c = {}, go = true) => { await race({ ...base, ...c }, go); settle(); } } });
        await (${scene.toString()})(w, ${JSON.stringify(at)});
        v.game.loop.advance(1 / 60);
      })()`);
    }
    // The interface animates in real time; give it a moment.
    await page.waitForTimeout(name === 'results' || name === 'menu' ? 1500 : 250);
    if (scene) await page.evaluate('window.vetnang.game.loop.advance(1 / 60)');
    await page.screenshot({ path: `${out}/${name}.png` });
    const s = await page.evaluate('window.vetnang.state()');
    console.log(`${name.padEnd(10)} ${((Date.now() - t0) / 1000).toFixed(1)} s  s=${(s.s ?? 0).toFixed(0)} ${s.kmh.toFixed(0)} km/h slip ${s.slip.toFixed(0)}° calls ${s.calls} tris ${s.triangles} gpu ${s.gpuMs?.toFixed(1)} ms`);
  }
} catch (error) {
  errors++;
  console.log('[failed]', String(error.message ?? error).slice(0, 700));
} finally {
  await browser.close();
}
process.exit(errors ? 2 : 0);
