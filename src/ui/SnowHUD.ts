import type { GameEventMap, GameEventName, HuntSnapshot } from '../core/types';
import { t } from '../i18n';
import { SCALES } from '../racing/dragon';
import { DAY_FINDS } from '../racing/finds';
import { shortName } from '../racing/gifts';
import type { HatId } from '../racing/hats';
import { dayOf, HUNT_MEDALS, MEDALS, medalsFor } from '../racing/SnowHunt';
import { fill, h, svg, type Child } from './dom';
import { Digits } from './digits';
import { EMBER, FEATHER, findPicture, HOOF, PENNANT, PHEASANT, RIVAL, SCALE, SNOWMAN } from './findIcons';
import { taskText } from './TaskList';
import { formatInt } from './format';
import { mirrorBox } from './mirrorBox';
import { play } from './motion';
import { reveal, StyleSlot } from './steps';

/** Seconds that a message stays, and a rare one. */
const SHORT = 1.7;
const LONG = 3.2;
/** Pixels that a message keeps from what stands beside it. */
const GAP = 8;
/** Links of the chain for one step of the multiplier. */
const LINKS = 4;
const HIGHEST = 5;
/** Steps of the frost at the edge of the picture. */
const FROST = 12;

type Tone = 'good' | 'gold' | 'bad' | 'plain';

/** What the race display adds in the snow mode: the row of good things, the hoofprints, messages, and the frame of the mirror. */
export class SnowHUD {
  /** Below the points, in the upper left corner. */
  readonly corner: HTMLElement;
  /** Mirror, messages and the white in front of everything. */
  readonly front: HTMLElement;

  private readonly times = document.createTextNode('');
  private readonly timesEl: HTMLElement;
  private readonly links: HTMLElement[];
  private readonly hooves: HTMLElement[];
  private readonly mirror: HTMLElement;
  private readonly lead = document.createTextNode('');
  private readonly leadEl = h('b', 'snow-lead', svg(RIVAL), this.lead);
  private readonly goal = document.createTextNode('');
  private readonly goalName = document.createTextNode('');
  private readonly sun = h('i', 'sun');
  private readonly goalEl = h('b', 'snow-goal', this.sun, h('small', null, this.goalName), this.goal);
  private readonly metres = new Digits('000');
  private readonly bar: StyleSlot;
  private readonly label = document.createTextNode('');
  private readonly note = h('div', 'snow-note');
  private readonly frost = h('i', 'snow-frost');
  private readonly white = h('i', 'snow-white');

  private known: ReadonlySet<string> = new Set();
  private hats: readonly HatId[] = [];
  /** Days with a scale of the dragon. */
  private scales: readonly string[] = [];
  /** While the dragon is in the air, whatever else has to be said waits until the car is through. */
  private leaping = false;
  private waiting: (() => void) | null = null;
  /** It was told once in this run that something moves. */
  private stirred = false;
  private glass = false;
  private shownTimes = 0;
  private shownChain = -1;
  private shownTrails = -1;
  private shownLead: number | null = null;
  private shownGoal: number | null = null;
  /** The medal that comes next, 3 when all are reached. */
  private next = 0;
  /** A low screen: the messages begin right behind the row below the points. */
  private low = false;
  private past = false;
  private shownFrost = -1;
  /** 0..1 of the snow on the lens. */
  private breath = 0;
  private chased = false;
  private buried = false;
  /** Under the snow: which way to turn the wheel next, and how far the car is out. */
  private readonly turns = [h('i', { 'data-side': 'left' }), h('i', { 'data-side': 'right' })] as const;
  private readonly dug: StyleSlot;
  private readonly digEl: HTMLElement;
  private noteLeft = 0;
  private noteRank = 0;

  /** `clock`: what stands on the right of the messages. */
  constructor(private readonly clock: HTMLElement) {
    this.timesEl = h('b', 'snow-times', this.times);
    this.links = Array.from({ length: LINKS }, () => h('i', null));
    this.hooves = Array.from({ length: 4 }, () => h('i', 'snow-hoof', svg(HOOF)));
    this.corner = h('div', 'snow-corner', h('span', 'snow-chain', ...this.links), h('span', 'snow-hooves', ...this.hooves), this.leadEl, this.goalEl);
    const level = h('i', 'snow-gap-fill');
    this.bar = new StyleSlot(level.style);
    this.mirror = h('div', 'snow-mirror',
      h('i', 'snow-glass'),
      h('p', 'snow-gap', h('span', null, this.label), h('b', null, this.metres.el, h('small', null, ' m')), h('i', 'snow-gap-bed', level)));
    const out = h('i', 'snow-dig-fill');
    this.dug = new StyleSlot(out.style);
    this.digEl = h('div', 'snow-dig', this.turns[0], h('span', null, out), this.turns[1]);
    this.front = h('div', 'snow-front', this.frost, this.white, this.digEl, this.mirror, this.note);
    this.relabel();
  }

  /** The multiplier stands behind the points. */
  get multiplier(): HTMLElement {
    return this.timesEl;
  }

  relabel(): void {
    this.label.data = t.snow.behind;
    if (this.goalName.data) this.goalName.data = t.snow.duel.goal;
  }

  /** `glass`: the renderer draws a picture into the frame. `known`: what the album holds already. */
  /** `known`: what is in the album. `hats`: those in the garage. */
  start(glass: boolean, known: ReadonlySet<string>, hats: readonly HatId[], scales: readonly string[]): void {
    this.known = known;
    this.hats = hats;
    this.scales = scales;
    this.glass = glass;
    this.mirror.dataset.glass = glass ? '1' : '';
    this.restart();
    this.place();
  }

  restart(): void {
    this.leaping = this.stirred = false;
    this.waiting = null;
    this.noteLeft = 0;
    this.note.dataset.on = this.corner.dataset.under = '';
    this.shownTimes = 0;
    this.shownChain = this.shownTrails = this.shownFrost = -1;
    this.shownLead = null;
    this.leadEl.hidden = this.goalEl.hidden = true;
    this.shownGoal = null;
    this.next = 0;
    this.past = false;
    this.goalEl.dataset.past = '';
    this.chased = this.buried = false;
    this.breath = 0;
    this.mirror.dataset.on = this.white.dataset.on = this.digEl.dataset.on = '';
  }

  /** Puts the frame where the renderer puts the picture. */
  place(): void {
    const box = mirrorBox(window.innerWidth, window.innerHeight);
    this.low = window.innerHeight <= 656;
    const { style } = this.front;
    style.setProperty('--mx', `${box.x}px`);
    style.setProperty('--my', `${box.y}px`);
    style.setProperty('--mw', `${box.width}px`);
    style.setProperty('--mh', `${this.glass ? box.height : 0}px`);
  }

  update(s: HuntSnapshot, dt: number): void {
    if (s.multiplier !== this.shownTimes) {
      const rose = s.multiplier > this.shownTimes && this.shownTimes > 0;
      const fell = s.multiplier < this.shownTimes;
      this.shownTimes = s.multiplier;
      this.times.data = s.multiplier > 1 ? `×${s.multiplier}` : '';
      if (rose) play(this.timesEl, [{ transform: 'scale(1.7)', opacity: 0.2 }, { transform: 'none', opacity: 1 }], 320);
      if (fell) play(this.timesEl, [{ transform: 'translateY(-.7em)', color: 'var(--red-text)' }, { transform: 'none', color: 'var(--red-text)', offset: 0.35 }, { transform: 'none' }], 900);
    }
    if (s.chain !== this.shownChain) {
      this.shownChain = s.chain;
      const lit = s.multiplier >= HIGHEST ? LINKS : s.chain % LINKS;
      for (let i = 0; i < LINKS; i++) this.links[i].dataset.on = i < lit ? '1' : '';
      this.corner.dataset.full = s.multiplier >= HIGHEST ? '1' : '';
    }
    if (s.trails !== this.shownTrails) {
      this.shownTrails = s.trails;
      for (let i = 0; i < this.hooves.length; i++) this.hooves[i].dataset.on = i < s.trails ? '1' : '';
    }
    if (s.lead !== this.shownLead) {
      this.shownLead = s.lead;
      this.leadEl.hidden = s.lead === null;
      if (s.lead !== null) {
        this.lead.data = `${s.lead < 0 ? '−' : '+'}${formatInt(Math.abs(s.lead))}`;
        this.leadEl.dataset.trend = s.lead < 0 ? 'loss' : 'gain';
      }
    }
    const reached = medalsFor(s.points);
    if (reached !== this.next) {
      this.next = reached;
      const [medal, then] = [MEDALS[reached - 1], MEDALS[reached]];
      if (medal) this.say(3, 'gold', h('i', `sun sun-${medal}`), t.medals[medal], then ? `${t.medalsShort[then]} ${formatInt(HUNT_MEDALS[then])}` : '');
    }
    // What a friend has comes before the medals.
    const goal = s.goal ?? (reached < MEDALS.length ? HUNT_MEDALS[MEDALS[reached]] : null);
    if (goal !== this.shownGoal) {
      this.shownGoal = goal;
      this.goalEl.hidden = goal === null;
      this.goal.data = goal === null ? '' : s.goal === null && this.low ? `${goal / 1000}k` : formatInt(goal);
      this.goalName.data = s.goal === null ? '' : t.snow.duel.goal;
      this.sun.className = s.goal === null && goal !== null ? `sun sun-${MEDALS[reached]}` : '';
    }
    if (s.goal !== null && s.points > s.goal && !this.past) {
      this.past = true;
      this.goalEl.dataset.past = '1';
      this.say(3, 'gold', svg(RIVAL), t.snow.duel.ahead, formatInt(s.goal));
    }
    // No way left to follow enough of them: the empty ones go out.
    const lost = s.trails + s.left < s.needed;
    if ((this.corner.dataset.lost === '1') !== lost) this.corner.dataset.lost = lost ? '1' : '';

    // It stays in the mirror until it lies still: the metres run away from it.
    const gap = s.gap ?? s.fled;
    const chased = gap !== null;
    if (chased !== this.chased) {
      this.chased = chased;
      this.mirror.dataset.on = chased ? '1' : '';
    }
    if (gap !== null) {
      this.metres.set(Math.round(gap));
      this.bar.transform(reveal(1 - gap / 80));
      const close = s.gap !== null && gap < 20 ? '1' : '';
      if (this.mirror.dataset.close !== close) this.mirror.dataset.close = close;
    }
    // Its breath stays on the lens for a moment after it has gone.
    this.breath = Math.max(s.danger, this.breath - dt / 0.9);
    const frost = Math.round(Math.max(0, this.breath - 0.35) * 1.5 * FROST);
    if (frost !== this.shownFrost) {
      this.shownFrost = frost;
      this.frost.style.opacity = String(Math.min(1, frost / FROST));
    }
    if (s.buried !== this.buried) {
      this.buried = s.buried;
      this.white.dataset.on = this.digEl.dataset.on = s.buried ? '1' : '';
      this.turn(0);
    }
    if (s.buried) this.dug.transform(reveal(s.dug));
    if (this.noteLeft > 0 && (this.noteLeft -= dt) <= 0) {
      this.note.dataset.on = this.corner.dataset.under = '';
      this.noteRank = 0;
    }
    this.leaping = s.leaps;
    if (this.waiting && !s.leaps && this.noteLeft <= 0) {
      this.waiting();
      this.waiting = null;
    }
  }

  /** One message at a time. A small one does not push away a big one. */
  private say(rank: number, tone: Tone, picture: Child, title: string, detail: string, points = 0): void {
    if (this.noteLeft > 0.4 && rank < this.noteRank) return;
    if (this.leaping && rank < 4) return;
    this.noteRank = rank;
    this.noteLeft = rank > 1 ? LONG : SHORT;
    fill(this.note, picture, h('p', null, h('strong', null, title), detail && h('span', null, detail)), points > 0 && h('b', null, `+${formatInt(points)}`));
    this.note.dataset.tone = tone;
    this.note.dataset.on = '1';
    this.makeRoom();
    play(this.note, [{ transform: 'translate(-50%, -.5em)', opacity: 0 }, { transform: 'translate(-50%, 0)', opacity: 1 }], 220);
  }

  /** On a low screen a message stands as high as the row of good things: between that and the clock, or instead of the row when it is too long. */
  private makeRoom(): void {
    const { style } = this.note;
    style.left = this.corner.dataset.under = '';
    if (!this.low || this.mirror.dataset.on) return;
    const width = this.note.offsetWidth;
    const from = Math.max(...[...this.corner.children].map((el) => el.getBoundingClientRect().right)) + GAP;
    const to = this.clock.getBoundingClientRect().left - GAP;
    const long = width > to - from;
    if (long) this.corner.dataset.under = '1';
    style.left = `${Math.min(Math.max(window.innerWidth / 2, long ? 0 : from + width / 2), to - width / 2)}px`;
  }

  /** Lights the arrow of the side that comes next; before the first turn both. */
  private turn(side: number): void {
    this.turns[0].dataset.on = side <= 0 ? '1' : '';
    this.turns[1].dataset.on = side >= 0 ? '1' : '';
  }

  /** What a mistake costs, told before the display has moved. */
  private get cost(): string {
    return this.shownTimes > 1 ? `×${this.shownTimes} → ×${this.shownTimes - 1}` : '';
  }

  onEvent<K extends GameEventName>(name: K, payload: GameEventMap[K]): void {
    const { snow } = t;
    switch (name) {
      case 'snow:pile': {
        const e = payload as GameEventMap['snow:pile'];
        const worth = e.points > 0 && e.multiplier > 1 ? `×${e.multiplier}` : '';
        if (e.find) {
          const fresh = !this.known.has(e.find);
          if (fresh) this.known = new Set([...this.known, e.find]);
          const word = (DAY_FINDS as readonly string[]).includes(e.find) ? snow.onlyToday : fresh && snow.fresher;
          this.say(fresh ? 1 : 0, e.kind === 'gold' ? 'gold' : 'good', findPicture(e.find), t.finds[e.find].name, [word, worth].filter(Boolean).join('  '), e.points);
        } else if (e.kind === 'boost') this.say(0, 'good', svg(EMBER), snow.piles.boost, worth, e.points);
        else if (e.kind === 'ice' || e.kind === 'rock') this.say(1, 'bad', null, snow.piles[e.kind], this.cost);
        break;
      }
      case 'snow:man': {
        const e = payload as GameEventMap['snow:man'];
        if (e.phase === 'hit') this.say(3, 'gold', svg(SNOWMAN), snow.man, e.multiplier > 1 ? `×${e.multiplier}` : '', e.points);
        else this.say(3, 'gold', svg(SNOWMAN), snow.worn(snow.hats[e.hat]), this.hats.includes(e.hat) ? '' : snow.hatKept);
        break;
      }
      case 'snow:gift': {
        const e = payload as GameEventMap['snow:gift'];
        const by = shortName(e.by || snow.gifts.somebody, 20);
        if (e.phase === 'near') this.say(1, 'plain', svg(PENNANT), snow.gifts.near(by), '');
        else {
          const fresh = !this.known.has(e.thing);
          if (fresh) this.known = new Set([...this.known, e.thing]);
          this.say(3, 'gold', findPicture(e.thing), t.finds[e.thing].name, [snow.gifts.from(by), fresh && snow.fresher].filter(Boolean).join('  '));
        }
        break;
      }
      case 'snow:trail': {
        const e = payload as GameEventMap['snow:trail'];
        if (!e.found) this.say(0, 'plain', null, snow.trailLost, snow.trail(e.trails, e.needed));
        // More than it takes is counted on.
        else this.say(2, 'good', svg(HOOF), snow.trail(e.trails, Math.max(e.trails, e.needed)), e.trails === e.needed ? snow.waits : '', e.points);
        break;
      }
      case 'snow:avalanche': {
        const e = payload as GameEventMap['snow:avalanche'];
        if (e.phase === 'start') this.say(4, 'bad', null, e.again ? snow.again : snow.avalanche, snow.avalancheAbout);
        else if (e.phase === 'buried') this.say(4, 'bad', null, snow.buried, snow.buriedAbout);
        else this.say(4, 'gold', null, snow.escaped, e.phase === 'close' ? snow.close(formatInt(Math.max(1, e.gap))) : '', e.points);
        break;
      }
      case 'snow:dig': {
        const e = payload as GameEventMap['snow:dig'];
        if (e.phase === 'swing') this.turn(-e.side);
        else if (e.kept > 1) this.say(4, 'good', null, snow.free, snow.kept(e.kept));
        break;
      }
      case 'snow:slide': {
        const e = payload as GameEventMap['snow:slide'];
        if (e.phase === 'loose') {
          if (e.early) this.say(3, 'bad', null, snow.stirs, snow.stirsAbout);
        } else if (e.phase === 'dodged') this.say(0, 'good', null, snow.dodged, '', e.points);
        else if (e.phase === 'hit') this.say(1, 'bad', null, snow.hit, this.cost);
        break;
      }
      case 'snow:task':
        this.say(2, 'gold', h('i', { class: 'task-mark', 'data-done': true }), taskText((payload as GameEventMap['snow:task']).task), snow.taskDone);
        break;
      case 'snow:bird': {
        const e = payload as GameEventMap['snow:bird'];
        const feathers = snow.feathers(e.caught, e.of);
        if (e.phase === 'rises') {
          const tell = (): void => this.say(3, 'gold', svg(PHEASANT), snow.bird, snow.birdAbout);
          if (this.leaping) this.waiting = tell;
          else tell();
        }
        else if (e.phase === 'feather') this.say(0, 'good', svg(FEATHER), feathers, '', e.points);
        else if (e.phase === 'followed') this.say(2, 'gold', svg(PHEASANT), snow.birdThanks, feathers, e.points);
        else this.say(0, 'plain', null, snow.birdGone, feathers);
        break;
      }
      case 'snow:dragon': {
        const e = payload as GameEventMap['snow:dragon'];
        const { dragon } = snow;
        if (e.phase === 'swims' && !this.stirred) {
          this.stirred = true;
          this.say(3, 'plain', null, dragon.stirs, '');
        } else if (e.phase === 'leaps') {
          this.leaping = true;
          this.noteLeft = Math.min(this.noteLeft, 0.01);
        } else if (e.phase === 'gate') {
          this.leaping = false;
          this.say(4, 'gold', null, dragon.gate, dragon.breath, e.points);
        } else if (e.phase === 'scale') {
          const day = dayOf(new Date());
          const fresh = !this.scales.includes(day) && this.scales.length < SCALES;
          if (fresh) this.scales = [...this.scales, day];
          const n = this.scales.length;
          this.say(4, 'gold', svg(SCALE), dragon.scale(n, SCALES), !fresh ? (n < SCALES ? dragon.again : '') : n === 1 ? dragon.first : n < SCALES ? dragon.more : dragon.all, e.points);
        }
        break;
      }
      case 'snow:saola': {
        const e = payload as GameEventMap['snow:saola'];
        if (e.phase === 'glimpse') this.say(2, 'plain', null, snow.glimpse, '');
        else this.say(5, 'gold', findPicture('sao-la'), snow.saola, snow.saolaAbout, e.points);
        break;
      }
    }
  }
}
