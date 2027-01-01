import type { BoostLevel, GameEventMap, GameEventName, GameMode, RaceSnapshot, RacerSnapshot, RewardKind } from '../core/types';
import { FEATURE_FLAGS } from '../features/flags';
import { ConditionHUD } from '../features/hud/ConditionHUD';
import { TelemetryPanel } from '../features/telemetry/TelemetryPanel';
import type { HatId } from '../racing/hats';
import { fill, h, svg, uid } from './dom';
import { Digits } from './digits';
import { numberMarks, say, t, type LocalText } from '../i18n';
import { clockValue, formatDecimal, formatDelta, formatInt, formatTime } from './format';
import { Minimap } from './Minimap';
import { play } from './motion';
import { ICONS } from './icons';
import { SnowHUD } from './SnowHUD';
import { reveal, shift, StyleSlot, turn } from './steps';

const GEARS = ['R', 'N', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
const LEVELS = ['0', '1', '2', '3'] as const;

/** The meter is not to scale: the last stage is only a few points of energy but must be seen at a glance. */
const BEAM = 400;
const STOPS = [0, 0.5, 0.84, 1] as const;

/** Seconds that things stay on screen. */
const NOTICE = 2.6;
/** Between two figures of the gap to the best run: hundredths that change with every picture cannot be read. */
const DELTA = 0.1;
const ZONE = 3.4;
const LINE = 1.9;
const MOVE = 1.6;
const DRIFT_LINGER = 0.45;

interface FeedLine {
  el: HTMLElement;
  label: Text;
  detail: Text;
  gain: Text;
  left: number;
  kind: RewardKind;
  value: number;
}

function rewardDetail(kind: RewardKind, value: number): string {
  if (!(value > 0)) return '';
  switch (kind) {
    case 'drift': return `${formatInt(value)} m`;
    case 'cleanExit':
    case 'cleanLine': return `${formatInt(value)} km/h`;
    case 'slipstream':
    case 'landing': return t.seconds(formatDecimal(value));
    case 'nearMiss': return `${formatDecimal(Math.max(0.1, value))} m`;
    default: return '';
  }
}

/** A light beam that gets thicker towards the right, cut in three at the thresholds of levels 2 and 3. */
function buildBeam(): { el: SVGSVGElement; fills: SVGRectElement[] } {
  const top = (x: number): number => 31 - 5 - (21 * x) / BEAM;
  const shapes: string[] = [];
  const clips: string[] = [];
  for (let k = 0; k < 3; k++) {
    const a = STOPS[k] * BEAM + (k ? 3 : 0);
    const b = STOPS[k + 1] * BEAM - (k < 2 ? 3 : 0);
    const id = uid('beam');
    const points = `${a} 31 ${a} ${top(a).toFixed(1)} ${b} ${top(b).toFixed(1)} ${b} 31`;
    clips.push(`<clipPath id="${id}"><polygon points="${points}"/></clipPath>`);
    shapes.push(`<polygon class="beam-bed" points="${points}"/><g clip-path="url(#${id})"><rect class="beam-fill" data-step="${k + 1}" x="${a}" y="0" width="${b - a}" height="34"/></g>`);
  }
  const el = svg(`<svg class="beam" viewBox="-2 0 ${BEAM + 4} 33" aria-hidden="true"><defs>${clips.join('')}</defs>${shapes.join('')}</svg>`);
  return { el, fills: [...el.querySelectorAll<SVGRectElement>('.beam-fill')] };
}

/** The race display. `update` runs every frame: it compares numbers and writes only what changed. */
export class RaceHUD {
  readonly el: HTMLElement;
  readonly map = new Minimap();
  private readonly condition = new ConditionHUD();
  readonly telemetry = FEATURE_FLAGS.F09_TELEMETRY ? new TelemetryPanel() : null;

  private readonly place = new Digits('00');
  private readonly placeOf = document.createTextNode('');
  private readonly placeMove = h('i', 'place-move');
  private readonly splitText = document.createTextNode('');
  private readonly splitEl: HTMLElement;
  private readonly score = new Digits('00,000');
  private readonly scoreOf = document.createTextNode('');
  private readonly track = h('div', 'progress-line');
  private readonly trackFill: StyleSlot;
  private readonly toGo = new Digits('00.0', 2);
  private readonly clock = new Digits('00:00.00', 5);
  private readonly snow = new SnowHUD(this.clock.el);
  private readonly best = document.createTextNode('');
  private readonly bestEl: HTMLElement;
  private readonly speed = new Digits('000');
  private readonly gear = document.createTextNode('1');
  private readonly gearEl: HTMLElement;
  private readonly boostName = document.createTextNode('');
  private readonly boostLabel = document.createTextNode('');
  private readonly bestLabel = document.createTextNode('');
  private readonly boostNameEl: HTMLElement;
  private readonly cluster: HTMLElement;
  private readonly fills: StyleSlot[];
  private readonly driftMetres = new Digits('0,000');
  private readonly driftNeedle: StyleSlot;
  private readonly feed = h('div', 'feed');
  private readonly lines: FeedLine[];
  private readonly notice: HTMLElement;
  private readonly noticeMain = document.createTextNode('');
  private readonly noticeSub = document.createTextNode('');
  private readonly zone: HTMLElement;
  private readonly zoneName = document.createTextNode('');
  /** What the sign and the zone name say, to say it again in another language. */
  private passed: GameEventMap['checkpoint'] | null = null;
  private rained = false;
  private zoneText: LocalText | null = null;
  private readonly wrong: HTMLElement;

  private ticks: StyleSlot[] = [];
  private player: RacerSnapshot | null = null;
  private stale = true;
  private mode: GameMode | null = null;
  private shownPosition = 0;
  private shownBest: number | null | undefined;
  private shownGear = 99;
  private shownReady: BoostLevel | -1 = -1;
  private shownLevel: BoostLevel | -1 = -1;
  private shownWrong = false;
  private hot = false;
  private drifting = false;
  private lastTime = 0;
  private noticeLeft = 0;
  private deltaLeft = 0;
  /** The gap to the best run is known all the time. */
  private live = false;
  private zoneLeft = 0;
  private moveLeft = 0;
  private driftLeft = 0;

  /** Energy at which the boost of this car can be lit at levels 1, 2 and 3. */
  private need: readonly number[] = [12, 55, 95];

  constructor(private readonly readyChanged: (level: BoostLevel) => void) {
    const beam = buildBeam();
    this.fills = beam.fills.map((rect) => new StyleSlot(rect.style));
    const done = h('i', 'progress-fill');
    this.trackFill = new StyleSlot(done.style);
    this.track.append(h('span', 'progress-bed', done));
    const needle = h('i', 'drift-needle');
    this.driftNeedle = new StyleSlot(needle.style);

    this.splitEl = h('div', 'standing standing-split', this.splitText);
    this.bestEl = h('div', 'best', this.bestLabel, ' ', this.best);
    this.gearEl = h('span', 'gear', this.gear);
    this.boostNameEl = h('span', 'boost-name', this.boostName);
    const drift = h('div', 'drift',
      h('span', 'drift-fan', h('i', 'drift-axis'), needle),
      h('span', 'drift-text', this.driftMetres.el, h('small', null, ' m')),
    );
    this.lines = Array.from({ length: 3 }, () => {
      const label = document.createTextNode('');
      const detail = document.createTextNode('');
      const gain = document.createTextNode('');
      const el = h('div', 'feed-line', h('span', null, label), h('span', 'feed-detail', detail), h('b', null, gain));
      this.feed.append(el);
      return { el, label, detail, gain, left: 0, kind: 'drift', value: 0 };
    });
    this.notice = h('div', 'notice', h('strong', null, this.noticeMain), h('span', null, this.noticeSub));
    this.zone = h('div', 'zone', h('span', null, this.zoneName), h('i', 'ray'));
    this.wrong = h('div', 'wrong');

    this.cluster = h('div', 'cluster',
      this.feed,
      h('div', 'dial', drift, this.gearEl, h('span', 'speed', this.speed.el), h('small', 'unit', 'km/h')),
      h('div', 'boost', h('div', 'boost-head', h('span', 'boost-label', this.boostLabel), this.condition.tow, this.boostNameEl), beam.el),
    );
    this.el = h('div', { class: 'hud', 'aria-hidden': 'true' },
      this.snow.front,
      h('div', 'hud-left',
        h('div', 'standing standing-place', this.place.el, h('small', null, this.placeOf), this.placeMove),
        this.splitEl,
        h('div', 'standing standing-score', this.score.el, h('small', null, this.scoreOf), this.snow.multiplier),
        this.snow.corner,
        h('div', 'progress', this.track, h('span', 'progress-left', this.toGo.el, ' km')),
        this.condition.car,
      ),
      h('div', 'hud-right', h('div', 'clock', this.clock.el), this.bestEl, this.map.el),
      this.cluster,
      this.telemetry?.el,
      this.notice,
      this.zone,
      this.wrong,
    );
    this.relabel();
  }

  /** Writes the fixed texts and what is still on the screen for a moment in the current language. */
  relabel(): void {
    this.bestLabel.data = t.race.best;
    this.boostLabel.data = t.boost.label;
    const { decimal, group } = numberMarks();
    this.toGo.setSign(decimal);
    this.score.setSign(group);
    this.driftMetres.setSign(group);
    // The target of the drift challenge is written when the race is taken over.
    this.stale = true;
    this.snow.relabel();
    this.telemetry?.relabel();
    this.shownLevel = this.shownReady = -1;
    this.setWrong(this.shownWrong);
    if (this.zoneText) this.zoneName.data = say(this.zoneText);
    if (this.passed) this.writeCheckpoint(this.passed);
    else if (this.rained) this.writeRain();
    for (const line of this.lines) if (line.label.data) this.writeLine(line);
  }

  /** Call when the HUD is shown for a new race. `need`: the boost thresholds of the player's car, if it has its own. The rest is for the snow mode. */
  start(need: readonly number[] | undefined, mirror: boolean, known: ReadonlySet<string>, hats: readonly HatId[], scales: readonly string[]): void {
    if (need) this.need = need;
    this.snow.start(mirror, known, hats, scales);
    this.begin();
  }

  /** The window has another size. */
  resize(): void {
    this.map.resize();
    this.snow.place();
  }

  private begin(): void {
    this.stale = true;
    this.lastTime = 0;
    this.noticeLeft = this.zoneLeft = this.moveLeft = this.driftLeft = this.deltaLeft = 0;
    this.live = false;
    this.drifting = false;
    this.splitText.data = '';
    this.splitEl.dataset.trend = '';
    for (const line of this.lines) {
      line.left = 0;
      line.el.dataset.on = '';
    }
    for (const el of [this.notice, this.zone, this.placeMove]) el.dataset.on = '';
    this.cluster.dataset.drift = '';
    this.setWrong(false);
    this.snow.restart();
    this.condition.restart();
    this.telemetry?.restart();
    this.map.restart();
    this.map.resize();
  }

  /** Racers changed: one tick on the progress line for each. */
  private adopt(s: RaceSnapshot): void {
    this.stale = false;
    this.player = s.racers.find((r) => r.isPlayer) ?? null;
    for (const old of [...this.track.querySelectorAll('.tick')]) old.remove();
    this.ticks = s.racers.map((racer) => {
      const mark = h('b', racer.isPlayer ? 'tick-me' : null);
      if (!racer.isPlayer) mark.style.backgroundColor = racer.colorHex;
      const carrier = h('i', 'tick', mark);
      if (racer.isPlayer) this.track.append(carrier);
      else this.track.prepend(carrier);
      return new StyleSlot(carrier.style);
    });
    this.placeOf.data = `/${s.racers.length}`;
    this.shownPosition = 0;
    if (s.mode !== this.mode) {
      this.mode = s.mode;
      this.el.dataset.mode = s.mode;
    }
    this.scoreOf.data = s.driftTarget === null ? '' : `/${formatInt(s.driftTarget)}`;
    this.map.resize();
  }

  update(s: RaceSnapshot, dt: number): void {
    if (s.time < this.lastTime - 0.5) this.begin();
    this.lastTime = s.time;
    if (this.stale || s.racers.length !== this.ticks.length) this.adopt(s);
    const { racers } = s;
    const length = Math.max(1, s.length);

    this.speed.set(Math.min(999, Math.round(Math.abs(s.speedKmh))));
    if (s.gear !== this.shownGear) {
      this.shownGear = s.gear;
      this.gear.data = GEARS[Math.max(0, Math.min(GEARS.length - 1, s.gear + 1))];
    }
    const hot = this.hot ? s.rpm > 0.9 : s.rpm > 0.95;
    if (hot !== this.hot) {
      this.hot = hot;
      this.gearEl.dataset.hot = hot ? '1' : '';
    }

    this.updateBoost(s);
    this.clock.set(clockValue(s.time));
    if (s.bestTime !== this.shownBest) {
      this.shownBest = s.bestTime;
      this.best.data = formatTime(s.bestTime);
      this.bestEl.hidden = s.bestTime === null;
    }

    if (s.position !== this.shownPosition) {
      this.shownPosition = s.position;
      this.place.set(s.position);
    }
    if (s.mode === 'drift') this.score.set(Math.max(0, Math.round(s.driftScore)));
    if (s.hunt) {
      this.score.set(s.hunt.points);
      this.snow.update(s.hunt, dt);
    }
    this.trackFill.transform(reveal(s.progress));
    this.toGo.set(Math.max(0, Math.ceil((length - s.distance) / 100)));
    for (let i = 0; i < racers.length; i++) this.ticks[i].transform(shift(racers[i].distance / length));

    this.updateDrift(s, dt);
    this.condition.update(s.condition, dt);
    if (s.delta !== null) this.writeDelta(s.delta, dt);
    else if (this.live) {
      // The recording has ended before the road has: the corner belongs to the checkpoints again.
      this.live = false;
      this.splitEl.dataset.trend = '';
    }
    if (s.wrongWay !== this.shownWrong) this.setWrong(s.wrongWay);
    if (this.player) this.map.draw(this.player, racers, length, s.speedKmh, dt);

    if (this.noticeLeft > 0 && (this.noticeLeft -= dt) <= 0) {
      this.notice.dataset.on = '';
      // From the middle of the view into the corner, where it stays until the next checkpoint.
      if (!this.live) this.splitEl.dataset.trend = this.notice.dataset.trend;
    }
    if (this.zoneLeft > 0 && (this.zoneLeft -= dt) <= 0) this.zone.dataset.on = '';
    if (this.moveLeft > 0 && (this.moveLeft -= dt) <= 0) this.placeMove.dataset.on = '';
    for (let i = 0; i < this.lines.length; i++) {
      const line = this.lines[i];
      if (line.left > 0 && (line.left -= dt) <= 0) line.el.dataset.on = '';
    }
  }

  private updateBoost(s: RaceSnapshot): void {
    const { need, fills } = this;
    const e = s.energy;
    fills[0].transform(reveal(e / need[1]));
    fills[1].transform(reveal((e - need[1]) / (need[2] - need[1])));
    // The last stage is a lamp: lit means "all the way is possible now".
    fills[2].transform(reveal(s.boostReady === 3 ? 1 : 0));
    if (s.boostReady === this.shownReady && s.boostLevel === this.shownLevel) return;
    const rose = s.boostLevel > this.shownLevel && this.shownLevel >= 0;
    const unlocked = s.boostLevel === 0 && s.boostReady > this.shownReady && s.boostReady > 1 && this.shownReady >= 0;
    if (s.boostReady !== this.shownReady) this.readyChanged(s.boostReady);
    this.shownReady = s.boostReady;
    this.shownLevel = s.boostLevel;
    this.cluster.dataset.ready = LEVELS[s.boostReady];
    this.cluster.dataset.level = LEVELS[s.boostLevel];
    this.boostName.data = t.boost.levels[s.boostLevel || s.boostReady];
    if (rose || unlocked) {
      play(this.boostNameEl, [{ transform: 'translateX(1.2em)', opacity: 0 }, { transform: 'none', opacity: 1 }], 260);
    }
  }

  private updateDrift(s: RaceSnapshot, dt: number): void {
    const sliding = s.drifting && s.driftDistance >= 3;
    if (sliding) {
      this.driftMetres.set(Math.min(9999, Math.floor(s.driftDistance)));
      this.driftNeedle.transform(turn(Math.min(80, s.driftAngle * 1.5)));
      this.driftLeft = DRIFT_LINGER;
    } else if (this.driftLeft > 0) {
      this.driftLeft -= dt;
    }
    const show = sliding || this.driftLeft > 0;
    if (show !== this.drifting) {
      this.drifting = show;
      this.cluster.dataset.drift = show ? '1' : '';
    }
  }

  private setWrong(active: boolean): void {
    this.shownWrong = active;
    this.wrong.dataset.on = active ? '1' : '';
    fill(this.wrong, active && svg(ICONS.uturn), active && t.race.wrongWay);
  }

  /** The names of places enter from the left on their own ray of light, like the title of a scene. */
  showZone(name: LocalText): void {
    this.zoneText = name;
    this.zoneName.data = say(name);
    this.zone.dataset.on = '1';
    this.zoneLeft = ZONE;
  }

  onEvent<K extends GameEventName>(name: K, payload: GameEventMap[K]): void {
    if (name !== 'finish' || (payload as GameEventMap['finish']).vehicle === this.player?.id) this.telemetry?.onEvent(name, payload, this.shownBest ?? null);
    switch (name) {
      case 'reward': {
        const e = payload as GameEventMap['reward'];
        if (e.vehicle === this.player?.id) this.addLine(e.kind, e.value, e.energy);
        break;
      }
      case 'checkpoint': this.passCheckpoint(payload as GameEventMap['checkpoint']); break;
      case 'rain': this.warnOfRain(); break;
      case 'zone': this.showZone((payload as GameEventMap['zone']).name); break;
      case 'position': this.changePlace(payload as GameEventMap['position']); break;
      default: if (this.mode === 'snow') this.snow.onEvent(name, payload);
    }
  }

  private writeLine(line: FeedLine): void {
    line.label.data = t.rewards[line.kind];
    line.detail.data = rewardDetail(line.kind, line.value);
  }

  private addLine(kind: RewardKind, value: number, energy: number): void {
    const line = this.lines.reduce((a, b) => (b.left < a.left ? b : a));
    line.kind = kind;
    line.value = value;
    this.writeLine(line);
    line.gain.data = energy >= 0.5 ? `+${Math.round(energy)}` : '';
    line.left = LINE;
    line.el.dataset.on = '1';
    // Newest at the bottom, next to the meter it fills.
    this.feed.append(line.el);
    play(line.el, [{ transform: 'translateX(1.4em)', opacity: 0 }, { transform: 'none', opacity: 1 }], 220);
  }

  private writeCheckpoint(e: GameEventMap['checkpoint']): void {
    const time = formatTime(e.time, 2);
    this.noticeMain.data = e.delta === null ? time : formatDelta(e.delta);
    // The championship gives a point for what comes after the last one.
    const sprint = this.mode === 'championship' && e.index === e.total - 1;
    this.noticeSub.data = sprint ? t.race.finalSector : t.race.checkpoint(e.index + 1, e.total) + (e.delta === null ? '' : `  ${time}`);
  }

  private passCheckpoint(e: GameEventMap['checkpoint']): void {
    // Driving for its own sake: no clock, so no split either. In the snow the middle of the view belongs to what is found.
    if (this.mode === 'free' || this.mode === 'snow') return;
    const trend = e.delta === null ? '' : e.delta <= 0 ? 'gain' : 'loss';
    this.passed = e;
    this.writeCheckpoint(e);
    this.notice.dataset.trend = trend;
    this.notice.dataset.on = '1';
    this.noticeLeft = NOTICE;
    if (this.live) return;
    this.splitText.data = e.delta === null ? '' : formatDelta(e.delta);
    this.splitEl.dataset.trend = '';
  }

  private writeRain(): void {
    this.noticeMain.data = t.race.rain;
    this.noticeSub.data = t.race.rainMeans;
  }

  private warnOfRain(): void {
    this.passed = null;
    this.rained = true;
    this.writeRain();
    this.notice.dataset.trend = '';
    this.notice.dataset.on = '1';
    this.noticeLeft = NOTICE;
  }

  /** The gap to the best run, in the corner where otherwise the one of the last checkpoint stands. */
  private writeDelta(delta: number, dt: number): void {
    this.live = true;
    if ((this.deltaLeft -= dt) > 0) return;
    this.deltaLeft = DELTA;
    const text = formatDelta(delta);
    if (text === this.splitText.data) return;
    this.splitText.data = text;
    this.splitEl.dataset.trend = delta <= 0 ? 'gain' : 'loss';
  }

  private changePlace(e: GameEventMap['position']): void {
    const up = e.position < e.previous;
    this.placeMove.dataset.on = up ? 'up' : 'down';
    this.moveLeft = MOVE;
    play(this.place.el, [{ transform: `translateY(${up ? '.32em' : '-.32em'})`, opacity: 0.1 }, { transform: 'none', opacity: 1 }], 300);
  }
}
