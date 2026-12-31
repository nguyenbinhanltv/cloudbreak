import host from 'virtual:host';
import { Game } from './core/Game';
import { SaveData } from './core/SaveData';
import { readFlags } from './features/flags';
import { language, setLanguage, t } from './i18n';
import { en } from './i18n/en';
import { vi } from './i18n/vi';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const ui = document.querySelector<HTMLElement>('#ui')!;
const splash = document.querySelector<HTMLElement>('#splash')!;

await host.open();
const save = new SaveData(host.store ?? undefined, host.first);
save.settings.language = setLanguage(save.settings.language);
document.documentElement.lang = language;
document.title = t.brand.title;
canvas.setAttribute('aria-label', t.boot.canvas);
splash.querySelector('p')!.textContent = t.boot.opening;

// From here on this file tells what went wrong; before, the small script in index.html does.
document.documentElement.dataset.started = 'true';

function fail(what: 'noWebgl' | 'lost' | 'failed', reload = true): void {
  splash.hidden = false;
  splash.className = 'failed';
  // English is also what stands there before anybody has chosen, and the switch is in the menu, which does not come now.
  const packs = language === 'vi' ? [vi] : [en, vi];
  splash.querySelector('p')!.textContent = packs.map((pack) => pack.boot[what].title).join('\n');
  splash.querySelector('small')!.textContent = packs.map((pack) => pack.boot[what].hint).join('\n');
  if (!reload) return;
  // A phone in full screen has no reload button of its own.
  const again = (): void => location.reload();
  splash.addEventListener('click', again);
  window.addEventListener('keydown', (event) => event.key === 'Enter' && again());
}

async function boot(): Promise<void> {
  if (!document.createElement('canvas').getContext('webgl2')) {
    fail('noWebgl', false);
    return;
  }
  try {
    const query = new URLSearchParams(location.search);
    const debug = query.has('debug');
    readFlags(query);
    const game = new Game(canvas, ui, save, debug);
    let lost = false;
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      lost = true;
      game.halt();
      fail('lost');
    });
    await game.start();
    if (lost) {
      game.halt();
      return;
    }
    if (debug) (await import('./core/DebugTools')).installDebugTools(game);
    splash.classList.add('done');
    setTimeout(() => (splash.hidden = splash.classList.contains('done')), 700);
    document.documentElement.dataset.ready = 'true';
  } catch (error) {
    console.error(error);
    fail('failed');
  }
}

void boot();
