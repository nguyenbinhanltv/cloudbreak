/**
 * Shows the RUN version (run/dist) in a copy of RUN's game frame: same attributes, same Content-Security-Policy, files
 * below cdn-assets/ from another address and under other names. What RUN answers comes from the page around the frame
 * (tools/run-standin.ts), which keeps saves and the list of the day in this browser.
 *
 *   RUN_STANDIN=1 npx vite build --config run/vite.config.ts
 *   node tools/run-frame.mjs                       serves it: http://127.0.0.1:5391
 *   tools/heavy.sh node tools/run-frame.mjs --test <folder for pictures> [--mobile]
 *   tools/heavy.sh node tools/run-frame.mjs --test <folder for pictures> --roads 0|1    one half of the roads, instead
 */
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const args = process.argv.slice(2);
const test = args.includes('--test') ? args[args.indexOf('--test') + 1] : null;
const mobile = args.includes('--mobile');
const roads = args.includes('--roads') ? args[args.indexOf('--roads') + 1] : null;
const PORT = test ? (roads ? 5399 + 3 * Number(roads) : mobile ? 5396 : 5393) : 5390;
const DIST = join(import.meta.dirname, '../run/dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.ktx2': 'image/ktx2', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const [GAME, HOST, CDN] = [0, 1, 2].map((n) => `http://127.0.0.1:${PORT + n}`);
// Without a hash for scripts written into the page: RUN promises none, so the build must not need any.
const CSP = [
  "default-src 'self'", "script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval' blob:", `connect-src 'self' blob: data: ${CDN}`, `img-src 'self' data: blob: ${CDN}`, `media-src 'self' data: blob: ${CDN}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "font-src 'self' data: https://fonts.gstatic.com", "frame-src 'none'", `frame-ancestors ${HOST}`, "object-src 'none'", "base-uri 'none'",
  "form-action 'none'", "worker-src 'self' blob:", "child-src 'none'", 'sandbox allow-scripts allow-forms allow-pointer-lock',
].join('; ');
const served = { files: 0, bytes: 0 };

function files(folder, headers, allowed) {
  return createServer((request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname));
    const name = allowed(path);
    let size = 0;
    try { size = name === null ? 0 : statSync(join(folder, name)).size; } catch { /* not there */ }
    if (!size) { response.writeHead(404, { 'access-control-allow-origin': '*' }); response.end(); return; }
    served.files++;
    served.bytes += size;
    response.writeHead(200, { 'content-type': TYPES[extname(name)] ?? 'application/octet-stream', 'content-length': size, 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin', 'x-content-type-options': 'nosniff', ...headers });
    createReadStream(join(folder, name)).pipe(response);
  });
}
const stamp = (path) => createHash('sha256').update(path).digest('hex').slice(0, 10);

/** The page around the frame. Runs in the browser. */
function around(cdn, stamps, slow) {
  const frame = document.querySelector('iframe');
  const read = (key, otherwise) => JSON.parse(localStorage.getItem(key) ?? 'null') ?? otherwise;
  const write = (key, value) => localStorage.setItem(key, JSON.stringify(value));
  const others = [['mountaingoat', 15250], ['lan_anh', 12840], ['drift.dad', 11300], ['pho_enjoyer', 9750], ['snowplough', 8420], ['kestrel', 6900], ['nobrakes', 4100]].map(([username, score], i) => ({ profileId: `p${i}`, username, score }));
  const me = { profileId: 'me', username: 'visitor' };
  const list = () => {
    const mine = read('best', null);
    return [...others, ...(mine === null ? [] : [{ ...me, score: mine }])].sort((a, b) => b.score - a.score).map((e, i) => ({ ...e, rank: i + 1 }));
  };
  window.log = [];
  window.tell = (hook, value) => frame.contentWindow.postMessage({ hook, value }, '*');
  const answers = {
    hello: () => ({ profile: { id: me.profileId, username: me.username }, edges: window.edges ?? { top: 0, right: 0, bottom: 0, left: 0 }, guest: window.guest ?? false }),
    getAllData: () => {
      // RUN finds out late who plays, and refuses what was asked before.
      if (window.unsure-- > 0) throw new Error('[H5Storage] request aborted: identity changed before send');
      return read('app', {});
    },
    setItem: (key, value) => {
      if (typeof value !== 'string' || !key || key.includes('.') || key.startsWith('__')) throw new Error('INVALID_ARGUMENT');
      if (new Blob([value]).size > 1_000_000) throw new Error('PAYLOAD_TOO_LARGE');
      write('app', { ...read('app', {}), [key]: value });
    },
    resolveAssetUrls: (paths) => paths.map((path) => (stamps[path] ? { path, status: 'ok', url: `${cdn}/${stamps[path]}/${path}` } : { path, status: 'error', error: 'ASSET_NOT_FOUND' })),
    submitScore: ({ score, duration, mode }) => {
      if (mode !== 'snow' || !Number.isFinite(score) || duration < 70) return { accepted: false, rank: null };
      if (score > read('best', -1)) write('best', score);
      return { accepted: true, rank: list().find((e) => e.profileId === 'me').rank };
    },
    getPagedScores: ({ limit }) => ({ entries: list().slice(0, limit), totalEntries: list().length, playerRank: null }),
    getMyRank: () => {
      const mine = list().find((e) => e.profileId === 'me');
      return { rank: mine?.rank ?? null, score: mine?.score ?? null, totalPlayers: list().length };
    },
    // Gifts lie with RUN, not with the player: `window.gifts` are those of others.
    ugcBrowse: ({ contentType, limit }) => {
      if (window.offline) throw new Error('offline');
      return { entries: [...(window.gifts ?? []), ...read('gifts', [])].filter((e) => e.contentType === contentType).sort((a, b) => b.createdAt - a.createdAt).slice(0, limit) };
    },
    ugcMine: ({ contentType }) => {
      if (window.guest) throw new Error('sign in');
      return { entries: read('gifts', []).filter((e) => e.contentType === contentType) };
    },
    ugcCreate: ({ contentType, data }) => {
      if (window.offline) throw new Error('offline');
      if (!/^[\w-]{1,64}$/.test(contentType) || new Blob([JSON.stringify(data)]).size > 102400) throw new Error('INVALID_ARGUMENT');
      const entry = { id: `own-${read('gifts', []).length}`, contentType, data, authorId: me.profileId, authorName: me.username, createdAt: Date.now(), useCount: 0 };
      write('gifts', [...read('gifts', []), entry]);
      return entry;
    },
    ugcUse: (id) => ({ useCount: (window.gifts ?? []).find((e) => e.id === id).useCount += 1 }),
    note: () => undefined,
    funnel: () => undefined,
    canLike: () => ({ available: true }),
    likeState: () => ({ isLiked: false, likesCount: 3 }),
    like: () => ({ shown: true, dismissed: true, liked: false }),
    haptic: () => undefined,
    getPermissionStatus: () => 'askable',
    requestPermission: () => ({ outcome: 'granted', status: 'granted' }),
    submitMessage: ({ channels }) => ({ messageId: 'm', results: channels.map((channel) => ({ channel, status: 'scheduled', id: 'n' })) }),
    launchIntent: () => window.intent ?? { kind: 'organic' },
    shareLink: () => ({ shareUrl: 'https://w.run/s/x', shareLinkId: 'x' }),
    canShareFile: () => ({ supported: true }),
    shareFile: () => ({ cancelled: false }),
    leave: () => true,
  };
  addEventListener('message', ({ data, source }) => {
    if (source !== frame.contentWindow || !data?.id) return;
    window.log.push([data.call, ...(data.call === 'setItem' ? [data.args[0], data.args[1].length] : data.call === 'resolveAssetUrls' ? [data.args[0].length] : data.args)]);
    let reply;
    try { reply = { id: data.id, ok: true, value: answers[data.call](...data.args) }; } catch (error) { reply = { id: data.id, ok: false, value: error.message }; }
    setTimeout(() => source.postMessage({ reply }, '*'), slow);
  });
  frame.src = frame.dataset.src;
}

const { readdirSync } = await import('node:fs');
const paths = readdirSync(join(DIST, 'cdn-assets'), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name).slice(join(DIST, 'cdn-assets').length + 1));
const stamps = Object.fromEntries(paths.map((path) => [path, stamp(path)]));
// Without the line about the viewport a phone lays the page out 980 pixels wide, and the game never sees a small screen.
const page = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>Frame of RUN, copied</title><body style="margin:0;background:#222"><iframe style="border:0;width:100vw;height:100vh;display:block" data-src="${GAME}/index.html${test ? '?debug' : ''}" sandbox="allow-scripts allow-same-origin allow-downloads allow-forms allow-presentation allow-orientation-lock" allow="clipboard-read *; clipboard-write *; autoplay *; camera; microphone; gamepad *"></iframe><script>(${around})(${JSON.stringify(CDN)}, ${JSON.stringify(stamps)}, 60)</script>`;

const servers = [
  // Deploying takes cdn-assets/ out of the bundle: whoever asks for a file there by its path gets nothing.
  files(DIST, { 'content-security-policy': CSP }, (path) => (path.startsWith('/cdn-assets') ? null : path === '/' ? 'index.html' : path)).listen(PORT, '127.0.0.1'),
  createServer((_, response) => { response.writeHead(200, { 'content-type': 'text/html' }); response.end(page); }).listen(PORT + 1, '127.0.0.1'),
  files(join(DIST, 'cdn-assets'), {}, (path) => { const [, mark, ...rest] = path.split('/'); const name = rest.join('/'); return stamps[name] === mark ? name : null; }).listen(PORT + 2, '127.0.0.1'),
];

if (!test) console.log(`The game in the frame: ${HOST}`);
else {
  const giveUp = setTimeout(() => { console.log('[gave up]'); process.exit(3); }, 90_000);
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
  let failed = 0;
  const check = (what, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${more === '' ? '' : `  ${typeof more === 'string' ? more : JSON.stringify(more)}`}`); };
  try {
    // RUN puts a bar of 56 pixels on both sides of the game on a phone of 844 x 390.
    const context = await browser.newContext({ viewport: mobile ? { width: 732, height: 390 } : { width: 1280, height: 720 }, hasTouch: mobile, isMobile: mobile });
    const view = await context.newPage();
    const said = new Map();
    const note = (text) => { const key = text.slice(0, 300); said.set(key, (said.get(key) ?? 0) + 1); };
    view.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|allow-same-origin for its sandbox/.test(m.text()) && note(`[${m.type()}] ${m.text()}`));
    view.on('pageerror', (error) => note(`[pageerror] ${error.stack ?? error}`));
    const workers = [];
    view.on('worker', (w) => workers.push(w.url().slice(0, 30)));
    await view.addInitScript(() => { window.gifts = [{ id: 'g1', contentType: 'snow-gift', data: { version: 1, thing: 'khen', place: 0 }, authorId: 'p3', authorName: 'kestrel', createdAt: Date.now() - 36e5, useCount: 0 }]; });
    if (mobile) await view.addInitScript(() => { window.edges = { top: 36, right: 20, bottom: 14, left: 44 }; });
    const open = async () => {
      await view.goto(`${HOST}/`);
      for (let i = 0; i < 100 && !view.frames().some((f) => f.url().startsWith(GAME)); i++) await view.waitForTimeout(50);
      const frame = view.frames().find((f) => f.url().startsWith(GAME));
      await frame.waitForFunction(() => document.documentElement.dataset.ready === 'true' || document.getElementById('splash').className === 'failed', null, { timeout: 40_000 });
      return frame;
    };
    const shot = (name) => view.screenshot({ path: join(test, `run-${mobile ? 'phone' : 'desk'}-${name}.png`) });
    let frame = await open();
    check('starts without an origin of its own', await frame.evaluate(() => self.origin === 'null' && document.documentElement.dataset.ready === 'true'));
    console.log(`     menu: ${served.files} files, ${(served.bytes / 1e6).toFixed(1)} MB`);
    if (roads) {
      for (const [i, trackId] of (await frame.evaluate(() => window.vetnang.game.catalog.tracks.map((t) => t.id))).entries()) {
        if (i % 2 !== Number(roads)) continue;
        const kmh = await frame.evaluate(async ([track, n]) => {
          const v = window.vetnang;
          const cars = v.game.catalog.vehicles;
          // A new player's mode is the snow, which has a road of its own.
          await v.race({ trackId: track, mode: 'quick', vehicleId: cars[n % cars.length].id });
          v.auto(); v.step(8);
          return Math.round(v.game.session.race.player.telemetry.speed * 3.6);
        }, [trackId, i]);
        check(`${trackId} races`, kmh > 40, `${kmh} km/h, ${served.files} files so far, ${(served.bytes / 1e6).toFixed(0)} MB`);
        await shot(trackId);
      }
      check('no error or warning', said.size === 0);
      for (const [text, n] of said) console.log(`     ${n}x ${text}`);
      throw 'done';
    }
    await shot('menu');
    const first = await frame.evaluate(async () => {
      const v = window.vetnang;
      document.querySelector('.page-main .menu-item').click();
      for (let i = 0; i < 600 && v.stage() !== 'intro'; i++) await new Promise((done) => setTimeout(done, 50));
      const { config } = v.game.session.race;
      const what = { mode: config.mode, track: config.trackId, today: config.daily === new Date().toISOString().slice(0, 10) };
      v.game.toMenu();
      for (let i = 0; i < 100 && v.stage() !== 'menu'; i++) await new Promise((done) => setTimeout(done, 50));
      return what;
    });
    check('the first press of a new player starts the snow of the day', first.mode === 'snow' && first.track === 'oquyho' && first.today, first);
    await view.waitForTimeout(600);
    await frame.evaluate(() => {
      const item = (scope, words) => [...document.querySelectorAll(scope)].find((b) => words.test(b.textContent) && b.offsetParent).click();
      item('.event', /Snow Secrets/);
    });
    await view.waitForTimeout(900);
    await shot('setup');
    const day = new Date().toISOString().slice(0, 10);
    check('the list of the day is there before the first run', await frame.evaluate(() => document.querySelectorAll('.board-list li').length === 5));
    const race = await frame.evaluate(async () => {
      const v = window.vetnang;
      v.hold();
      await v.race({ trackId: 'oquyho', weatherId: 'first-snow', mode: 'snow', opponents: 0, daily: new Date().toISOString().slice(0, 10) });
      v.hold(); v.auto(); v.step(6);
      const { audio } = v.game;
      return { stage: v.stage?.(), kmh: Math.round(v.game.session.race.player.telemetry.speed * 3.6), synths: audio.synths, sounds: audio.bank?.buffers.size ?? 0, frameTop: getComputedStyle(document.documentElement).getPropertyValue('--frame-top') };
    });
    check('races', race.kmh > 40, race);
    const flags = await frame.evaluate(() => window.vetnang.game.session.race.hunt.gifts.map(({ gift }) => gift.by));
    check('finds the flag of another player in the snow', flags.join() === 'kestrel', flags);
    console.log(`     with the race: ${served.files} files, ${(served.bytes / 1e6).toFixed(1)} MB`);
    await shot('race');
    await view.evaluate(() => window.tell('pause'));
    await view.waitForTimeout(300);
    check('pauses when the frame covers it', await frame.evaluate(() => window.vetnang.game.paused && window.vetnang.game.audio.covered));
    await view.evaluate(() => window.tell('resume'));
    await view.waitForTimeout(200);
    check('hears again afterwards', await frame.evaluate(() => !window.vetnang.game.audio.covered));
    await frame.evaluate(() => window.vetnang.game.resume());
    await view.waitForTimeout(700);
    await frame.evaluate(() => { const v = window.vetnang; v.hold(); v.auto(); v.until(2660, 100); });
    await shot('avalanche');
    // With a picture drawn now and then: the postcard is taken from what is drawn.
    await frame.evaluate(async () => {
      const v = window.vetnang;
      v.auto();
      for (let s = 2700; s <= 4205; s += 40) {
        v.until(s, 10);
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      }
      v.until(4205, 120);
      v.step(4);
    });
    await view.waitForTimeout(1200);
    await shot('results');
    const covers = (one, others) => frame.evaluate(([a, b]) => {
      const box = document.querySelector(a).getBoundingClientRect();
      return [...document.querySelectorAll(b)].filter((el) => el.offsetParent).map((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const r = range.getBoundingClientRect();
        return r.width && r.left < box.right && box.left < r.right && r.top < box.bottom && box.top < r.bottom ? el.textContent : '';
      }).filter(Boolean);
    }, [one, others]);
    const under = await covers('.result-card button', '.award .medal-time, .verdict, .result-time, .found p');
    check('the small postcard covers no words', !under.length, under);
    const beside = await covers('.page-results .found', '.result-facts span, .result-main .hero, .result-time, .result-best');
    check('the list covers no words', !beside.length, beside);
    const log = await view.evaluate(() => window.log);
    const calls = (name) => log.filter(([call]) => call === name);
    const names = await frame.evaluate(() => [...document.querySelectorAll('.page-results .board-list li')].map((li) => li.textContent));
    // A run over midnight (UTC) belongs to a day whose list is closed.
    if (day !== new Date().toISOString().slice(0, 10)) console.log('     the day changed during the run: run this again for the list');
    else check('enters the run on the list', calls('submitScore').length === 1 && names.some((n) => /You/.test(n)), names);
    check('feels the heaps', calls('haptic').length > 0, `${calls('haptic').length} times`);
    const steps = calls('funnel').map(([, number, name]) => `${number} ${name}`);
    check('tells RUN how far a newcomer gets', steps.join() === '1 menu,2 race_pressed,3 driving,4 first_heap,5 avalanche,6 finish', steps);
    check('asks nobody for a like after the first run', !calls('like').length);
    check('leaves no message before it was asked for', !calls('requestPermission').length && !calls('submitMessage').length);
    const reminded = await frame.evaluate(async () => {
      const ask = [...document.querySelectorAll('.page-results .btn')].find((b) => /tomorrow|ngày mai/.test(b.textContent));
      ask?.click();
      await new Promise((done) => setTimeout(done, 500));
      return ask?.textContent;
    });
    const message = (await view.evaluate(() => window.log.filter(([call]) => call === 'submitMessage')))[0]?.[1];
    check('leaves one for the next snow', message?.delaySeconds > 0 && message.delaySeconds < 48 * 3600 && message.notificationId === 'new-snow', `${reminded}: ${message?.body} in ${(message?.delaySeconds / 3600).toFixed(1)} h`);
    check('keeps to four buttons after a run', (await frame.evaluate(() => document.querySelectorAll('.page-results > .actions .btn').length)) <= 4);
    await view.waitForTimeout(1900);
    await frame.evaluate(() => [...document.querySelectorAll('.page-results > .actions .btn')].find((b) => /Bury a gift/.test(b.textContent))?.click());
    await view.waitForTimeout(700);
    await shot('bury');
    await frame.evaluate(async () => { document.querySelector('.page-bury .primary')?.click(); await new Promise((done) => setTimeout(done, 900)); });
    await shot('buried');
    const gift = (await view.evaluate(() => window.log.filter(([call]) => call === 'ugcCreate')))[0]?.[1];
    await frame.evaluate(async () => { document.querySelector('.page-bury .heading-back')?.click(); await new Promise((done) => setTimeout(done, 400)); });
    check('buries one of the things for whoever comes next, once a day', !!gift?.data.thing && gift.isPublic && !(await frame.evaluate(() => /Bury a gift/.test(document.querySelector('.page-results > .actions').textContent))), gift?.data);
    const card = await frame.evaluate(async () => {
      const wait = (ms) => new Promise((done) => setTimeout(done, ms));
      document.querySelector('.result-card button')?.click();
      const picture = document.querySelector('.postcard');
      for (let i = 0; i < 60 && !picture.naturalWidth; i++) await wait(50);
      return { words: picture.alt, wide: picture.naturalWidth, buttons: [...document.querySelectorAll('.page-postcard .actions .btn')].map((b) => b.textContent) };
    });
    await view.waitForTimeout(500);
    await shot('postcard');
    const behind = await covers('.postcard', '.page-postcard h2, .postcard-note, .page-postcard .btn');
    check('the postcard covers no words', !behind.length, behind);
    await frame.evaluate(async () => { document.querySelector('.page-postcard .actions .btn').click(); await new Promise((done) => setTimeout(done, 600)); });
    const sent = (await view.evaluate(() => window.log.filter(([call]) => call === 'shareFile')))[0]?.[1];
    check('sends the postcard through the frame', card.wide === 1280 && card.buttons.length === 2 && sent?.bytes > 40_000 && sent.type === 'image/jpeg', `${card.words}: ${sent?.filename}, ${Math.round(sent?.bytes / 1000)} kB, "${sent?.text}"`);
    await frame.evaluate(async () => { [...document.querySelectorAll('.page-postcard .btn')].find((b) => /link/.test(b.textContent)).click(); await new Promise((done) => setTimeout(done, 400)); });
    const told = await frame.evaluate(() => [...document.querySelectorAll('.page-postcard .btn')].map((b) => b.textContent));
    check('says so when the link was only copied', told.includes('Link copied') === !mobile, told);
    const invited = (await view.evaluate(() => window.log.filter(([call]) => call === 'shareLink')))[0]?.[1];
    check('makes a link for a friend', /^\d+-/.test(invited?.shareParams.duel) && /points/.test(invited.metadata.description), `${invited?.shareParams.duel}: "${invited?.metadata.description}"`);
    await view.waitForTimeout(1800);
    const saves = await view.evaluate(() => window.log.filter(([call]) => call === 'setItem'));
    // The last metres of a second run, with the points of a medal.
    await frame.evaluate(async () => {
      const v = window.vetnang;
      await v.game.restart();
      v.skip();
      v.step(3.6);
      v.place(4150, 0, 100);
      v.auto();
      v.game.session.race.hunt.snapshot.points = 12_000;
      for (let i = 0; i < 100 && v.stage() !== 'results'; i++) v.step(0.2);
    });
    await view.waitForTimeout(5000);
    const second = await view.evaluate(() => window.log.filter(([call]) => call === 'funnel' || call === 'like').slice(6).map(([call, number]) => `${call} ${number ?? ''}`.trim()));
    check('asks once for a like after the second run, with a medal', second.join() === 'funnel 7,like', second);
    check('sends the save to the account', saves.length > 0, saves.map(([, key, size]) => `${key} ${size}`).join(', '));
    const before = await frame.evaluate(() => Object.keys(window.vetnang.game.save.finds).length);
    // The browser itself keeps nothing for a frame like this: what is there after a new start came from the account.
    await view.addInitScript((duel) => { window.intent = { kind: 'share', params: { duel } }; window.unsure = 1; }, invited.shareParams.duel);
    frame = await open();
    await frame.waitForSelector('.page-duel[data-open="1"]', { timeout: 5000 }).catch(() => undefined);
    await view.waitForTimeout(400);
    await shot('challenge');
    const dared = await frame.evaluate(() => document.querySelector('.page-duel').innerText.replace(/\n+/g, ' / '));
    check('shows the challenge of a friend who sent that link', /A friend challenges you/.test(dared) && dared.includes(invited.metadata.description.match(/[\d,]+/)[0]), dared.slice(0, 80));
    await frame.evaluate(() => { [...document.querySelectorAll('.page-duel .btn')][1].click(); });
    const after = await frame.evaluate(() => Object.keys(window.vetnang.game.save.finds).length);
    check('knows the album again after a new start, also when RUN asks for patience', after > 0 && after === before, `${before} -> ${after}`);
    const licences = await frame.evaluate(async () => {
      document.querySelector('.licences a').click();
      for (let i = 0; i < 40 && !document.querySelector('.licences pre'); i++) await new Promise((done) => setTimeout(done, 50));
      return document.querySelector('.licences pre')?.textContent.length ?? 0;
    });
    check('shows the licences without another page', licences > 10_000, `${licences} letters`);
    const bank = await frame.evaluate(async () => { const { audio } = window.vetnang.game; await audio.unlock(); await audio.bank.loaded; return audio.bank.buffers.size; });
    check('makes its sounds beside the picture', workers.length > 0 && bank > 40, `${bank} sounds, workers ${[...new Set(workers)].join(' ')}`);
    check('asks for addresses in groups', calls('resolveAssetUrls').length < 60, `${calls('resolveAssetUrls').length} questions for ${calls('resolveAssetUrls').reduce((n, [, k]) => n + k, 0)} files`);
    console.log(`     events: ${[...new Set(log.filter(([c]) => c === 'note').map(([, n]) => n))].join(', ')}`);
    check('no error or warning', said.size === 0);
    for (const [text, n] of said) console.log(`     ${n}x ${text}`);
  } catch (error) { if (error !== 'done') { failed++; console.log('[stopped]', String(error.stack ?? error).slice(0, 1200)); } }
  clearTimeout(giveUp);
  await browser.close();
  for (const server of servers) server.close();
  process.exit(failed ? 1 : 0);
}
